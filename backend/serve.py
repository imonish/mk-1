"""
serve.py - MK-1 as one website: the pages and the API on a single address.

This is how MK-1 runs online (see deploy/README.md). For working on the code,
keep using `uvicorn main:app --reload` and `npm run dev` instead.

Try it on this PC:
    1. cd web, then: npm run build
    2. cd backend, then:   venv\\Scripts\\python.exe serve.py
    3. open http://127.0.0.1:8080

The pages come from ./site (on the server) or ../web/dist (on this PC).
Unlike main.py there is no open /api/chat here: every chat needs a login.
"""

import argparse
import asyncio
import logging
import mimetypes
import os
import sys
import time
from contextlib import asynccontextmanager
from pathlib import Path

import uvicorn
from dotenv import dotenv_values
from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse, Response
from starlette.datastructures import MutableHeaders

# Settings come from backend/.env (read when llm is imported below), and .env never
# replaces a setting the process already has. An update restarts MK-1 by running the
# new code in this same process (see main), which used to keep the old .env's values:
# a changed model or key didn't take effect. So drop whatever .env sets, then read it.
# (Only when this file is the program: a test that imports it may have read .env already.)
if __name__ == "__main__":
    for _name in dotenv_values(Path(__file__).resolve().parent / ".env"):
        os.environ.pop(_name, None)
START_ENV = dict(os.environ)  # the settings a restart hands on: none of .env's

import llm  # loads backend/.env
import media
import mk1
import translate

logging.basicConfig(level=logging.INFO, format="%(levelname)s:     %(message)s")
logger = logging.getLogger("nemotron-chat")

HERE = Path(__file__).resolve().parent

# "Today" (the daily limit, the admin stats) follows this time zone. Only Linux
# servers need it; on Windows the PC's own time zone is used.
if os.getenv("MK1_TIMEZONE") and hasattr(time, "tzset"):
    os.environ["TZ"] = os.environ["MK1_TIMEZONE"]
    time.tzset()

# Windows sometimes maps .js to text/plain, and browsers refuse to run that.
for ext, kind in {
    ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
    ".svg": "image/svg+xml", ".json": "application/json", ".woff2": "font/woff2",
    ".wasm": "application/wasm", ".webmanifest": "application/manifest+json",
}.items():
    mimetypes.add_type(kind, ext)


def find_site():
    for folder in (os.getenv("MK1_SITE_DIR"), HERE / "site", HERE.parent / "web" / "dist"):
        if folder and (Path(folder) / "index.html").is_file():
            return Path(folder).resolve()
    raise SystemExit("Can't find the built website. Run `npm run build` in the web folder first.")


SITE = find_site()
ASSETS = SITE / "assets"


class SecurityHeaders:
    """Adds a few standard safety headers to every response."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)

        async def send_with_headers(message):
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                headers.setdefault("X-Content-Type-Options", "nosniff")
                headers.setdefault("X-Frame-Options", "DENY")
                headers.setdefault("Referrer-Policy", "same-origin")
                if scope.get("scheme") == "https":
                    headers.setdefault("Strict-Transport-Security", "max-age=15552000")
            await send(message)

        await self.app(scope, receive, send_with_headers)


# Updates: after each upload, setup.sh writes a new VERSION file. The running
# server notices and restarts into the new code (the server you reach by SSH is
# not the one running the site, so it can't be restarted from there).
VERSION_FILE = HERE / "VERSION"


def read_version():
    try:
        return VERSION_FILE.read_text().strip() or None
    except OSError:
        return None


VERSION = read_version()
server = None  # the running web server, when started with `python serve.py`
restart_wanted = False


async def watch_for_updates():
    global restart_wanted
    while True:
        await asyncio.sleep(5)
        if server is not None and read_version() != VERSION:
            logger.info("A new version was uploaded: restarting MK-1.")
            restart_wanted = True
            server.should_exit = True
            return


@asynccontextmanager
async def lifespan(app):
    watcher = asyncio.create_task(watch_for_updates())
    yield
    watcher.cancel()


app = FastAPI(title="MK-1", docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan)
app.add_middleware(SecurityHeaders)

mk1.init_db()
app.include_router(mk1.router)


@app.get("/api/health")
def health():
    return {"status": "ok", "version": VERSION}


@app.api_route("/api/{rest:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"])
def api_not_found(rest: str):
    return JSONResponse({"detail": "Not found"}, status_code=404)


def send_file(file: Path, request: Request):
    # Built files have a fingerprint in their name, so browsers may keep them a year.
    # Everything else (index.html) is checked again on every visit, so updates show up.
    long_lived = ASSETS in file.parents
    headers = {"Cache-Control": "public, max-age=31536000, immutable" if long_lived else "no-cache"}
    media_type = mimetypes.guess_type(file.name)[0] or "application/octet-stream"
    packed = file.with_name(file.name + ".gz")  # made by deploy.py
    if packed.is_file():
        headers["Vary"] = "Accept-Encoding"
        if "gzip" in request.headers.get("accept-encoding", ""):
            headers["Content-Encoding"] = "gzip"
            return FileResponse(packed, media_type=media_type, headers=headers)
    return FileResponse(file, media_type=media_type, headers=headers)


@app.api_route("/{path:path}", methods=["GET", "HEAD"])
def site(path: str, request: Request):
    target = (SITE / path).resolve()
    if target != SITE and SITE not in target.parents:  # ../ tricks
        return Response("Not found", status_code=404, media_type="text/plain")
    if target.is_file():
        return send_file(target, request)
    if path.startswith("assets/") or "." in target.name:
        # A missing script or picture: say so, instead of sending the page.
        return Response("Not found", status_code=404, media_type="text/plain")
    # Every other address (/chat, /admin/people, ...) is a page of the app.
    return send_file(SITE / "index.html", request)


def env_value(value):
    """`--port $PORT` arrives as the literal text "$PORT" if nothing expanded it."""
    if isinstance(value, str) and value.startswith("$"):
        return os.getenv(value[1:]) or None
    return value


def main():
    global server
    parser = argparse.ArgumentParser(description="Run MK-1 (website + API) on one address.")
    parser.add_argument("--host", default=os.getenv("IP") or "127.0.0.1")
    parser.add_argument("--port", default=os.getenv("PORT") or "8080")
    args = parser.parse_args()
    host = env_value(args.host) or "127.0.0.1"
    port = int(env_value(args.port) or 8080)

    models = ", ".join(
        [f"{m.id}: {m.model} (key {'set' if m.api_key else 'NOT SET'})" for m in llm.MODELS.values()]
        + [f"{translate.ID}: {translate.MODEL} (key {'set' if translate.API_KEY else 'NOT SET'})"]
        + [f"{m.id}: {m.name} (key {'set' if m.api_key else 'NOT SET'})" for m in media.MODELS.values()]
    )
    logger.info("MK-1 %s | %s | pages: %s | database: %s", VERSION or "", models, SITE, mk1.DB_PATH)
    server = uvicorn.Server(uvicorn.Config(
        app,
        host=host,
        port=port,
        # The host's proxy says which address the visitor used (https) and who they are.
        proxy_headers=True,
        forwarded_allow_ips=os.getenv("FORWARDED_ALLOW_IPS", "*"),
        # On restart, cut answers that are still streaming after 5 s (they are saved).
        timeout_graceful_shutdown=5,
    ))
    server.run()
    if restart_wanted:
        # Start again in place (same address) with the new code, which reads .env afresh.
        os.execve(sys.executable, [sys.executable, *sys.argv], START_ENV)


if __name__ == "__main__":
    main()
