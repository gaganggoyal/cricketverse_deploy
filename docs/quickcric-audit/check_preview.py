"""Read-only smoke test for the local QuickCric standalone production build."""
import json
import time
from html.parser import HTMLParser
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, quote, urlsplit
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener

FRONTEND = Path(__file__).resolve().parents[2] / "frontend"
ORIGIN = "http://127.0.0.1:3617"
PAGES = [
    "/", "/setup", "/setup/teams", "/setup/captain", "/setup/batting-order",
    "/setup/bowling-overs", "/setup/bowling-order", "/setup/toss", "/setup/review",
    "/match/showcase", "/match/showcase?view=players", "/matches", "/tournament",
    "/multiplayer", "/studio", "/privacy", "/auth/login", "/result/probe",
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


def get(path, media=False):
    headers = {"Range": "bytes=0-31"} if media else {}
    with client.open(Request(ORIGIN + path, headers=headers), timeout=10) as response:
        assert response.status == (206 if media else 200), (path, response.status)
        body = response.read()
        assert body, path
        if media:
            assert response.headers.get("Content-Range", "").startswith("bytes 0-31/"), path
            assert len(body) == 32 and response.headers.get_content_type().startswith("audio/"), path
        return body, response.headers


def check():
    for attempt in range(40):
        try:
            get("/manifest.json")
            break
        except URLError:
            if attempt == 39:
                raise
            time.sleep(0.25)
    assets = Assets()
    for path in PAGES:
        html, headers = get(path)
        assert headers.get_content_type() == "text/html" and b"</html>" in html, path
        assert b'__next_error__' not in html, path
        assets.feed(html.decode())
    assert any(path.endswith(".js") for path in assets.paths)
    # Include lazy chunks such as the WebGL engine even though this probe runs no JS.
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
    for path in sorted(assets.paths):
        _, headers = get(path, media=path.endswith(".mp3"))
        assert headers.get_content_type() != "text/html", path
    try:
        get("/dashboard")
    except HTTPError as redirect:
        with redirect:
            assert redirect.code == 307
            target = urlsplit(redirect.headers["Location"])
            assert target.path == "/auth/login" and parse_qs(target.query) == {"redirect": ["/dashboard"]}
    else:
        raise AssertionError("Missing guest dashboard redirect")
    assert json.loads(get("/api/auth/me")[0])["user"] is None
    for path in ["/api/players?limit=11", "/api/stadiums"]:
        data, headers = get(path)
        rows = json.loads(data)
        assert isinstance(rows, list) and rows and all(row.get("name") for row in rows), path
        if path.startswith("/api/players"):
            assert len(rows) == 11
        print(path, len(rows), headers.get("X-QuickCric-Source", "database"))
    print(f"Passed {len(PAGES)} pages, dashboard redirect, {len(assets.paths)} resources and 3 guest API checks")


if __name__ == "__main__":
    check()
