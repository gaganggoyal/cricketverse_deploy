"""Local two-client multiplayer check. Start multiplayer.server on port 8001."""
import asyncio
import json
import subprocess
from pathlib import Path
from urllib.request import Request

import websockets

from check_preview import client


async def send(client, **data):
    await client.send(json.dumps(data))


async def read(client):
    return json.loads(await asyncio.wait_for(client.recv(), 8))


def quick_setup():
    frontend = Path(__file__).resolve().parents[2] / "frontend"
    return json.loads(subprocess.check_output([
        "node", "--import", "tsx", "-e",
        "console.log(JSON.stringify(require('./src/game/engine').quickSetup()))",
    ], cwd=frontend))


async def check(proxy_port=None):
    address = f"127.0.0.1:{proxy_port}/mp" if proxy_port else "127.0.0.1:8001"
    pair = quick_setup()
    settings = dict(user_id="qa-a", display_name="Captain A", format="T5", total_overs=5)
    req = Request(f"http://{address}/room/create", json.dumps(settings).encode(),
                  {"Content-Type": "application/json"})
    with client.open(req, timeout=5) as response:
        room = json.load(response)
    assert room["ws_url"] == f"/room/{room['room_id']}/ws"
    url = f"ws://{address}" + room["ws_url"]
    async with websockets.connect(url) as host, websockets.connect(url) as guest:
        await send(host, type="hello", host=True, team=pair["team_a"],
                   settings=room["settings"], **settings)
        assert (await read(host))["type"] == "room_created"
        await send(guest, type="hello", host=False, team=pair["team_b"],
                   user_id="qa-b", display_name="Captain B")

        async def both():
            a, b = await asyncio.gather(read(host), read(guest))
            assert a == b
            return a

        assert (await both())["type"] == "player_joined"
        for n in range(2):
            assert (await both())["type"] == "match_started"
            await send(host, type="auto", speed_ms=10)
            events = []
            while len(events) < 150:
                event = await both()
                events.append(event)
                if event["type"] == "match_over":
                    break
            kinds = [e["type"] for e in events]
            assert kinds.count("innings_break") == 1
            assert kinds[-1] == "match_over"
            interval = kinds.index("innings_break")
            assert events[interval-1]["score_a"]["r"] + 1 == events[interval]["target"]
            for side, innings, stream in (("a", 1, events[:interval]), ("b", 2, events[interval+1:-1])):
                assert stream and all(e["type"] == "ball" and e["innings"] == innings for e in stream)
                score = events[-1]["score_" + side]
                assert score["r"] == sum(e["runs"] for e in stream)
                assert score["w"] == sum(e["is_wicket"] for e in stream)
                assert score["b"] == sum(e["outcome"] not in ("WD", "NB") for e in stream)
            result = events[-1]
            a, b = result["score_a"]["r"], result["score_b"]["r"]
            assert result["winner"] == ("Match tied" if a == b else "Captain A" if a > b else "Captain B")
            print("Match", n+1, "both clients agreed on", len(events)-2, "deliveries and the result")
            if not n:
                await send(host, type="rematch")
                assert (await both())["type"] == "rematch_vote"
                await send(guest, type="rematch")


if __name__ == "__main__":
    asyncio.run(check())
