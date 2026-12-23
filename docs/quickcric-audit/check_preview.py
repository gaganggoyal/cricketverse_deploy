"""Read-only smoke test for the local standalone build or the live site."""
import argparse
import json
import time
from html.parser import HTMLParser
from http.client import HTTPSConnection
from io import BytesIO
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, quote, unquote, urljoin, urlsplit
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener

FRONTEND = Path(__file__).resolve().parents[2] / "frontend"
DEFAULT_PORT = 3617
LIVE = "https://quickcric.online"
PAGES = [
    "/", "/setup", "/setup/teams", "/setup/captain", "/setup/batting-order",
    "/setup/bowling-overs", "/setup/bowling-order", "/setup/toss", "/setup/review",
    "/match/showcase", "/match/showcase?view=players", "/matches", "/tournament",
    "/multiplayer", "/studio", "/terms", "/privacy", "/auth/login", "/result/probe",
]


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class Assets(HTMLParser):
    def __init__(self):
        super().__init__()
        self.paths = set()

    def handle_starttag(self, tag, attrs):
        for name, value in attrs:
            if name in ("href", "src") and value and value.startswith(("/_next/static/", "/icons/")):
                self.paths.add(urlsplit(value).path)


client = build_opener(ProxyHandler({}), NoRedirect())


def add_preview_port(group):
    def port_number(value):
        if not (value.isascii() and value.isdecimal() and 1 <= int(value) <= 65535):
            raise argparse.ArgumentTypeError("expected a port from 1 to 65535")
        return int(value)

    group.add_argument("--port", type=port_number, default=DEFAULT_PORT,
                       help="local frontend port on 127.0.0.1 (default: %(default)s)")


RETIRED = {
    "/billing": "/", "/referral": "/", "/watch": "/match/showcase",
    "/analytics": "/matches", "/fantasy": "/setup", "/coach": "/setup",
}


def check_redirects(origin, *, forwarded=False):
    # Connect only to origin. A simulated HTTPS hostname exercises proxy
    # routing on loopback without making DNS or network requests to that host.
    public = "https://preview.example.invalid" if forwarded else origin
    headers = {"Host": urlsplit(public).netloc, "X-Forwarded-Proto": "https"} if forwarded else {}
    expected = {**RETIRED, "/dashboard": "/auth/login", "/leaderboard": "/auth/login"}
    for path, destination in expected.items():
        for method in ("GET", "HEAD"):
            try:
                req = Request(origin + path, method=method, headers=headers)
                with client.open(req, timeout=10) as response:
                    raise AssertionError((path, method, "missing redirect", response.status))
            except HTTPError as redirect:
                with redirect:
                    assert redirect.code == 307, (path, method, redirect.code)
                    target = urlsplit(urljoin(public, redirect.headers["Location"]))
                    assert target[:2] == urlsplit(public)[:2], (path, method, target)
                    assert target.path == destination, (path, method, target)
                    query = {"redirect": [path]} if destination == "/auth/login" else {}
                    assert parse_qs(target.query) == query, (path, method, target)
    print(f"Passed GET and HEAD redirects for {len(expected)} routes on {public}")


def check(live=False, *, port=DEFAULT_PORT):
    # Reuse a single TLS connection for the hundreds of sequential asset checks.
    connection = HTTPSConnection(urlsplit(LIVE).hostname, timeout=15) if live else None

    def get(path):
        media = path.endswith(".mp3")
        headers = {"Range": "bytes=0-31"} if media else {}
        if connection:
            connection.request("GET", path, headers=headers)
            response = connection.getresponse()
        else:
            response = client.open(Request(f"http://127.0.0.1:{port}{path}", headers=headers), timeout=10)
        with response:
            body = response.read()
            if response.status >= 300:
                raise HTTPError(path, response.status, response.reason, response.headers, BytesIO(body))
            assert response.status == (206 if media else 200), (path, response.status)
            assert body, path
            if media:
                size = (FRONTEND / "public" / unquote(path.lstrip("/"))).stat().st_size
                assert response.headers.get("Content-Range") == f"bytes 0-31/{size}", path
                assert len(body) == 32 and response.headers.get_content_type().startswith("audio/"), path
            return body, response.headers

    try:
        check_routes(get, live)
        origin = LIVE if live else f"http://127.0.0.1:{port}"
        check_redirects(origin)
        if not live:
            check_redirects(origin, forwarded=True)
    finally:
        if connection:
            connection.close()


def check_routes(get, live):
    for attempt in range(40):
        try:
            get("/manifest.json")
            break
        except URLError:
            if live or attempt == 39:
                raise
            time.sleep(0.25)
    assets = Assets()
    for path in PAGES:
        html, headers = get(path)
        assert headers.get_content_type() == "text/html" and b"</html>" in html, path
        assert b'__next_error__' not in html, path
        assets.feed(html.decode())
    assert any(path.endswith(".js") for path in assets.paths)
    # Lazy chunk hashes in the working tree may differ from the deployed build.
    if not live:
        static = FRONTEND / ".next/static"
        for file in static.rglob("*"):
            if file.is_file() and file.suffix in {".js", ".css", ".woff2"}:
                assets.paths.add("/_next/static/" + quote(file.relative_to(static).as_posix()))
    manifest = json.loads(get("/manifest.json")[0])
    assert manifest["orientation"] == "any" and manifest["theme_color"] == "#090e19"
    for icon in manifest["icons"]:
        assert icon["src"].startswith("/icons/")
        assets.paths.add(icon["src"])
    for file in (FRONTEND / "public/arena").iterdir():
        if file.is_file() and not file.name.startswith("."):
            assets.paths.add("/arena/" + file.name)
    assets.paths.add("/sw.js")
    calls = {"/commentary/" + quote(file.name) for file in (FRONTEND / "public/commentary").glob("*.mp3")}
    assert {"/commentary/open-0.mp3", "/commentary/4-0.mp3", "/commentary/Stumped-0.mp3",
            "/commentary/show-bowled-0.mp3"} <= calls
    assets.paths.update(calls)
    print(f"Checking {len(assets.paths)} resources, including {sum(p.endswith('.mp3') for p in assets.paths)} audio ranges")
    for path in sorted(assets.paths):
        body, headers = get(path)
        if path.endswith(".js") and not live:
            for address in (b"quickcric.online/mp", b"quickcric.online/sim"):
                assert address not in body, (path, "embedded live service", address)
        assert headers.get_content_type() != "text/html", path
    for path in ["/result", "/player", "/share", "/match3d.html", "/this-page-does-not-exist"]:
        try:
            get(path)
        except HTTPError as error:
            with error:
                assert error.code == 404 and b"Page not found" in error.read(), path
        else:
            raise AssertionError(("Missing 404", path))
    sitemap = get("/sitemap.xml")[0]
    for path in RETIRED:
        assert (LIVE + path + "</loc>").encode() not in sitemap, path
    assert b"/terms</loc>" in sitemap
    assert json.loads(get("/api/auth/me")[0])["user"] is None
    try:
        get("/api/match-history")
    except HTTPError as error:
        with error:
            assert error.code == 401
    else:
        raise AssertionError("Guest history request should require sign-in")
    for path in ["/api/players?limit=11", "/api/stadiums"]:
        data, headers = get(path)
        rows = json.loads(data)
        assert isinstance(rows, list) and rows and all(row.get("name") for row in rows), path
        if path.startswith("/api/players"):
            assert len(rows) == 11
        print(path, len(rows), headers.get("X-QuickCric-Source", "database"))
    print(f"Passed {len(PAGES)} pages, 5 missing pages, sitemap, {len(assets.paths)} resources and 4 guest API checks")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    add_preview_port(mode)
    mode.add_argument("--live", action="store_true", help="check quickcric.online against this release's audio files")
    options = parser.parse_args()
    check(options.live, port=options.port)
