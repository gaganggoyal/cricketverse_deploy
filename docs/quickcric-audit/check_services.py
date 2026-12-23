"""Probe Caddy routes. Defaults to loopback with a frontend on 3617."""
import argparse
import asyncio
import json
import os
import site
import socket
import subprocess
import sys
import tempfile
import time
import uuid
from contextlib import ExitStack, contextmanager
from pathlib import Path
from urllib.error import URLError
from urllib.request import Request

import websockets

import check_room
from check_preview import DEFAULT_PORT, LIVE, add_preview_port, check_redirects, client

ROOT = Path(__file__).resolve().parents[2]
CADDYFILE = ROOT / "deployment/vps/Caddyfile"


def proxy_config(port, upstreams=None):
    # Run the real site's handlers without ACME, the www redirect or other sites.
    site = CADDYFILE.read_text().split("\nquickcric.online {\n", 1)[1].split("\n}", 1)[0]
    if upstreams:
        site = "\tbind 127.0.0.1\n" + site
        for target, local_port in upstreams.items():
            assert f"reverse_proxy {target}" in site
            site = site.replace(target, f"127.0.0.1:{local_port}")
    return "{\n\tadmin off\n\tauto_https off\n}\n\n:" + str(port) + " {\n" + site + "\n}\n"


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


@contextmanager
def local_stack(frontend_port=DEFAULT_PORT):
    with tempfile.TemporaryDirectory() as tmp, ExitStack() as stack:
        env = {"PATH": os.environ["PATH"], "HOME": tmp, "PYTHONUSERBASE": site.getuserbase(),
               "PYTHONDONTWRITEBYTECODE": "1"}

        def start(*cmd):
            process = stack.enter_context(subprocess.Popen(cmd, cwd=ROOT / "sim-engine", env=env))
            stack.callback(process.terminate)
            return process

        upstreams = {"frontend:3000": frontend_port}
        services = {}
        for target, app in [("sim-engine:8000", "server:app"), ("multiplayer:8001", "multiplayer.server:app")]:
            port = upstreams[target] = free_port()
            services[port] = start(sys.executable, "-m", "uvicorn", app, "--host", "127.0.0.1",
                                   "--port", str(port), "--ws", "websockets", "--log-level", "warning")
        for port, process in services.items():
            for attempt in range(100):
                if process.poll() is not None:
                    raise RuntimeError(f"Service exited at startup: {process.args}")
                try:
                    with socket.create_connection(("127.0.0.1", port), timeout=1):
                        break
                except OSError:
                    if attempt == 99:
                        raise
                    time.sleep(0.1)
        port = free_port()
        config = Path(tmp) / "Caddyfile"
        config.write_text(proxy_config(port, upstreams))
        start("caddy", "run", "--config", str(config))
        yield port


async def check(port=None, *, live=False):
    origin = LIVE if live else f"http://127.0.0.1:{port}"
    socket_origin = origin.replace("http", "ws", 1)

    def api(path, body=None):
        req = Request(origin + path, json.dumps(body).encode() if body else None,
                      {"Content-Type": "application/json"})
        with client.open(req, timeout=15 if live else 5) as response:
            assert response.headers["X-Content-Type-Options"] == "nosniff", path
            return json.load(response)

    for attempt in range(60):
        try:
            assert api("/sim/health")["status"] == "ok"
            rooms = api("/mp/rooms/open")
            assert isinstance(rooms, list) and (live or not rooms)
            assert api("/manifest.json")["short_name"] == "QuickCric"
            break
        except URLError:
            if live or attempt == 59:
                raise
            await asyncio.sleep(0.25)
    print("Caddy routed the frontend, simulation health and open-room requests")

    if not live:
        check_redirects(origin)

    pair = check_room.quick_setup()
    match_id = str(uuid.uuid4())
    start = api("/sim/match/start", dict(match_id=match_id, format="T5", total_overs=5,
                                       toss_winner="B", toss_decision="bat",
                                       team_a_players=pair["team_a"], team_b_players=pair["team_b"]))
    assert start["batting_first"] == "B" and start["ws_url"] == f"/match/{match_id}/live"
    async with websockets.connect(socket_origin + "/sim" + start["ws_url"]) as ws:
        await check_room.send(ws, action="auto", speed_ms=10)
        innings = [[]]
        for _ in range(150):
            event = await check_room.read(ws)
            data = event["data"]
            if event["type"] == "match_over":
                break
            if event["type"] == "innings_break":
                assert len(innings) == 1 and data["target"] == innings[0][-1]["score"] + 1
                innings.append([])
            else:
                assert event["type"] == "ball"
                innings[-1].append(data)
        assert event["type"] == "match_over" and len(innings) == 2
        card = api(f"/sim/match/{match_id}/scorecard")
        assert card["result"] == data and len(card["innings_results"]) == 2
        for side, balls, score in zip("BA", innings, card["innings_results"]):
            assert score["batting_team"] == side
            assert score["total"] == sum(ball["runs"] for ball in balls) == balls[-1]["score"]
            assert score["wickets"] == sum(ball["is_wicket"] for ball in balls) == balls[-1]["wickets"]
            assert score["balls"] == sum(ball["outcome"] not in ("WD", "NB") for ball in balls)
            assert data[f"team_{side.lower()}_score"] == f"{score['total']}/{score['wickets']}"
        b, a = (score["total"] for score in card["innings_results"])
        assert data["winner"] == ("tie" if a == b else "A" if a > b else "B")
        print("Simulation streamed", sum(map(len, innings)), "deliveries matching both scorecards")

    await check_room.check(origin + "/mp")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    add_preview_port(mode)
    mode.add_argument("--container-config", action="store_true", help="print Caddy config for isolated CI")
    mode.add_argument("--containers", action="store_true", help="probe the isolated CI stack on port 18080")
    mode.add_argument("--live", action="store_true",
                      help="run a temporary simulation and a two-client room with rematch on quickcric.online")
    options = parser.parse_args()
    if options.container_config:
        print(proxy_config(8080), end="")
    elif options.live:
        asyncio.run(check(live=True))
    elif options.containers:
        asyncio.run(check(18080))
    else:
        with local_stack(options.port) as proxy_port:
            asyncio.run(check(proxy_port))
