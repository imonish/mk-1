"""
mk1.py - the API the MK-1 website talks to (all routes start with /api).

    POST   /api/auth/login | /api/auth/signup | /api/auth/logout
    GET    /api/auth/me
    GET    /api/chats              POST /api/chats
    GET    /api/chats/{id}         PATCH / DELETE /api/chats/{id}
    POST   /api/chats/{id}/messages   -> streams the model's answer (SSE)
    GET    /api/models             the models in the chat box's picker
    POST   /api/media              add a picture (the raw file is the body)
    GET    /api/media/{id}         a picture or video (owner or admin only)
    GET    /api/usage
    GET    /api/admin/users        POST   /api/admin/users        (add a person)
    PATCH  /api/admin/users/{id}   DELETE /api/admin/users/{id}   (turn on/off, delete)
    POST   /api/admin/users/{id}/password                         (set a new password)
    GET    /api/admin/logins

Anyone can sign up with a username and password (no invite code).

Login is an http-only cookie. Everything is stored in mk1.db (SQLite) next to
this file. The model is called through llm.py, so the API key never leaves
the server.
"""

import hashlib
import hmac
import json
import asyncio
import logging
import os
import re
import secrets
import sqlite3
import time
from contextlib import contextmanager
from datetime import date

import anyio
from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel

import llm
import media
import translate

DB_PATH = os.getenv("MK1_DB_PATH") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "mk1.db")
DAILY_LIMIT = int(os.getenv("DAILY_LIMIT") or 50)
KEEPALIVE_SECONDS = 15  # while the model is quiet, ping the browser this often
COOKIE = "mk1_session"
SESSION_SECONDS = 30 * 24 * 3600  # stay logged in for 30 days
USERNAME_RE = re.compile(r"^[A-Za-z0-9_]{3,20}$")  # same rule as the Join page
MAX_FAILS = 10  # wrong passwords allowed for one username...
LOCK_MINUTES = 15  # ...within this many minutes, before logins pause

router = APIRouter(prefix="/api")
logger = logging.getLogger("nemotron-chat")


# ---------------------------------------------------------------------------
# Database
# ---------------------------------------------------------------------------

@contextmanager
def db():
    con = sqlite3.connect(DB_PATH)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys = ON")
    try:
        yield con
        con.commit()
    finally:
        con.close()


def init_db():
    with db() as con:
        con.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                username TEXT NOT NULL UNIQUE COLLATE NOCASE,
                password TEXT NOT NULL,
                role TEXT NOT NULL DEFAULT 'user',
                active INTEGER NOT NULL DEFAULT 1,
                used_day TEXT NOT NULL DEFAULT '',
                used_count INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER,
                joined_via TEXT,   -- 'owner', 'added' (by the admin), 'signup', or 'invite' (older accounts)
                invite_code TEXT   -- older accounts only: the invite code they joined with
            );
            CREATE TABLE IF NOT EXISTS sessions (
                token TEXT PRIMARY KEY,
                user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                expires_at INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS chats (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                title TEXT NOT NULL,
                updated_at INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS messages (
                id TEXT PRIMARY KEY,
                chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
                role TEXT NOT NULL,
                content TEXT NOT NULL,
                thinking TEXT,
                think_seconds INTEGER,
                created_at INTEGER NOT NULL,
                model TEXT,         -- which model wrote an answer: 'reasoning', 'coding', 'image', 'video'
                attachments TEXT    -- JSON list of media ids: pictures sent, or pictures/videos made
            );
            CREATE TABLE IF NOT EXISTS media (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                chat_id TEXT REFERENCES chats(id) ON DELETE CASCADE,  -- NULL until sent in a chat
                kind TEXT NOT NULL,    -- 'upload' (added by a person), 'image' or 'video' (made by MK-1)
                mime TEXT NOT NULL,
                width INTEGER,
                height INTEGER,
                size INTEGER NOT NULL,
                prompt TEXT,           -- made ones: the prompt they were made from
                description TEXT,      -- uploads: what the vision model saw (for Nemotron and Coding)
                created_at INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS logins (
                id TEXT PRIMARY KEY,
                username TEXT NOT NULL,
                at INTEGER NOT NULL,
                device TEXT NOT NULL,
                ok INTEGER NOT NULL
            );
            """
        )
        # Databases made before these columns existed get them added here.
        have = {r["name"] for r in con.execute("PRAGMA table_info(users)")}
        for column, kind in (("created_at", "INTEGER"), ("joined_via", "TEXT"), ("invite_code", "TEXT")):
            if column not in have:
                con.execute(f"ALTER TABLE users ADD COLUMN {column} {kind}")
        have = {r["name"] for r in con.execute("PRAGMA table_info(messages)")}
        for column in ("model", "attachments"):
            if column not in have:
                con.execute(f"ALTER TABLE messages ADD COLUMN {column} TEXT")
        con.execute("UPDATE users SET created_at = ? WHERE created_at IS NULL", (now_ms(),))
        sync_admin(con)


def sync_admin(con):
    """
    The admin account always matches ADMIN_USERNAME / ADMIN_PASSWORD in .env.
    Forgot the admin password? Change ADMIN_PASSWORD in backend/.env and restart the backend.
    """
    name = (os.getenv("ADMIN_USERNAME") or "").strip()
    password = (os.getenv("ADMIN_PASSWORD") or "").strip()
    if not name or not password:
        return
    if password == "change-me":
        logger.warning("ADMIN_PASSWORD in backend/.env is still 'change-me'. Pick your own, then restart.")
        return
    row = con.execute("SELECT * FROM users WHERE username = ?", (name,)).fetchone()
    if row is None:
        con.execute(
            """INSERT INTO users (id, username, password, role, created_at, joined_via)
               VALUES (?, ?, ?, 'admin', ?, 'owner')""",
            (new_id(), name, hash_password(password), now_ms()),
        )
        logger.info("Created the admin account '%s'.", name)
        return
    con.execute(
        "UPDATE users SET role = 'admin', active = 1, joined_via = 'owner' WHERE id = ?", (row["id"],)
    )
    if not check_password(password, row["password"]):
        set_password(con, row["id"], password)
        logger.info("Admin password for '%s' updated from backend/.env.", name)


def now_ms():
    return int(time.time() * 1000)


def new_id():
    return secrets.token_hex(6)


# Easy-to-type passwords like "Mango-River-Tiger-48", for new accounts made by the admin.
WORDS = (
    "apple amber arrow bamboo banana beach berry blue brave bread breeze bright candle canyon "
    "cedar cherry cloud clover comet coral cotton crystal daisy dawn desert dolphin dragon eagle "
    "ember falcon forest galaxy garden ginger glacier gold harbor hazel honey island ivory jade "
    "jasmine jungle kite lagoon lemon lily lotus lunar mango maple meadow melon meteor mint misty "
    "moon nectar ocean olive orbit orchid panda papaya pearl pepper pine planet plum polar quartz "
    "rain raven river robin rocket ruby saffron sage silver sky snow solar spark spring star stone "
    "storm sunny tiger thunder tulip valley velvet violet willow winter zebra"
).split()


def make_password():
    words = [secrets.choice(WORDS).capitalize() for _ in range(3)]
    return "-".join(words) + f"-{secrets.randbelow(90) + 10}"


# ---------------------------------------------------------------------------
# Passwords and sessions
# ---------------------------------------------------------------------------

def hash_password(password):
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 240_000)
    return f"{salt.hex()}${digest.hex()}"


def check_password(password, stored):
    salt_hex, digest_hex = stored.split("$")
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt_hex), 240_000)
    return hmac.compare_digest(digest.hex(), digest_hex)


def set_password(con, user_id, password):
    con.execute("UPDATE users SET password = ? WHERE id = ?", (hash_password(password), user_id))
    con.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))  # log out everywhere


def account_problem(username, password):
    """What's wrong with a new username/password, in words for the screen, or None."""
    if not USERNAME_RE.match(username):
        return "Username: use 3 to 20 letters, numbers or _"
    if len(password) < 6:
        return "Password must be at least 6 characters."
    return None


def add_user(con, username, password, joined_via):
    """Make an account and return its row. Raises ValueError with a message for the screen."""
    problem = account_problem(username, password)
    if problem:
        raise ValueError(problem)
    if con.execute("SELECT 1 FROM users WHERE username = ?", (username,)).fetchone():
        raise ValueError("That username is taken.")
    user_id = new_id()
    con.execute(
        """INSERT INTO users (id, username, password, created_at, joined_via)
           VALUES (?, ?, ?, ?, ?)""",
        (user_id, username, hash_password(password), now_ms(), joined_via),
    )
    return con.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()


def is_https(request):
    """True when the browser reached us over HTTPS, directly or through the host's proxy."""
    proto = request.headers.get("x-forwarded-proto", "").split(",")[0].strip().lower()
    return request.url.scheme == "https" or proto == "https"


def start_session(request, response, user_id):
    token = secrets.token_urlsafe(32)
    with db() as con:
        con.execute(
            "INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)",
            (token, user_id, int(time.time()) + SESSION_SECONDS),
        )
    # Online (HTTPS) the cookie is marked Secure, so browsers never send it unencrypted.
    response.set_cookie(
        COOKIE, token, max_age=SESSION_SECONDS, httponly=True, samesite="lax", path="/",
        secure=is_https(request),
    )


def current_user(request, admin=False):
    """Return the logged-in user's row, or raise 401/403."""
    token = request.cookies.get(COOKIE)
    row = None
    if token:
        with db() as con:
            row = con.execute(
                """SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
                   WHERE s.token = ? AND s.expires_at > ?""",
                (token, int(time.time())),
            ).fetchone()
    if row is None or not row["active"]:
        raise HTTPException(401, "Please log in again.")
    if admin and row["role"] != "admin":
        raise HTTPException(403, "Admins only")
    return row


def used_today(row):
    return row["used_count"] if row["used_day"] == date.today().isoformat() else 0


def user_json(row):
    return {
        "id": row["id"],
        "username": row["username"],
        "role": row["role"],
        "active": bool(row["active"]),
        "usedToday": used_today(row),
        "dailyLimit": DAILY_LIMIT,
    }


def device_name(ua):
    browser = (
        "Edge" if "Edg/" in ua else "Firefox" if "Firefox/" in ua
        else "Chrome" if "Chrome/" in ua else "Safari" if "Safari/" in ua else "Browser"
    )
    os_name = (
        "iPhone" if ("iPhone" in ua or "iPad" in ua) else "Android" if "Android" in ua
        else "Windows" if "Windows" in ua else "Mac" if "Mac OS" in ua
        else "Linux" if "Linux" in ua else "unknown device"
    )
    return f"{browser} on {os_name}"


def login_name(username):
    return username.strip().lower()[:64]


def record_login(request, username, ok):
    with db() as con:
        con.execute(
            "INSERT INTO logins (id, username, at, device, ok) VALUES (?, ?, ?, ?, ?)",
            (new_id(), login_name(username), now_ms(),
             device_name(request.headers.get("user-agent", "")), int(ok)),
        )


def too_many_fails(con, username):
    """True after MAX_FAILS wrong passwords in LOCK_MINUTES (counting since the last good login)."""
    name = login_name(username)
    since = now_ms() - LOCK_MINUTES * 60_000
    last_ok = con.execute(
        "SELECT MAX(at) FROM logins WHERE username = ? AND ok = 1", (name,)
    ).fetchone()[0] or 0
    fails = con.execute(
        "SELECT COUNT(*) FROM logins WHERE username = ? AND ok = 0 AND at > ?",
        (name, max(since, last_ok)),
    ).fetchone()[0]
    return fails >= MAX_FAILS


# ---------------------------------------------------------------------------
# Auth
# ---------------------------------------------------------------------------

class LoginBody(BaseModel):
    username: str
    password: str


class SignupBody(BaseModel):
    username: str
    password: str


@router.post("/auth/login")
def login(body: LoginBody, request: Request, response: Response):
    # Spaces at the ends are dropped (copy-paste often adds one), same as when signing up.
    username, password = body.username.strip(), body.password.strip()
    with db() as con:
        if too_many_fails(con, username):
            raise HTTPException(
                429, f"Too many wrong tries. Please wait {LOCK_MINUTES} minutes, then try again."
            )
        row = con.execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone()
    if row is None or not check_password(password, row["password"]):
        record_login(request, body.username, False)
        time.sleep(0.5)  # slow down password guessing a little
        raise HTTPException(401, "Wrong username or password.")
    if not row["active"]:
        record_login(request, row["username"], False)
        raise HTTPException(403, "This account is turned off. Ask Monish to turn it back on.")
    record_login(request, row["username"], True)
    start_session(request, response, row["id"])
    return user_json(row)


@router.post("/auth/signup")
def signup(body: SignupBody, request: Request, response: Response):
    username, password = body.username.strip(), body.password.strip()
    problem = account_problem(username, password)
    if problem:
        raise HTTPException(400, problem)
    with db() as con:
        try:
            row = add_user(con, username, password, "signup")
        except ValueError as exc:
            raise HTTPException(400, str(exc))
    record_login(request, username, True)
    start_session(request, response, row["id"])
    return user_json(row)


@router.post("/auth/logout", status_code=204)
def logout(request: Request, response: Response):
    token = request.cookies.get(COOKIE)
    if token:
        with db() as con:
            con.execute("DELETE FROM sessions WHERE token = ?", (token,))
    response.delete_cookie(
        COOKIE, path="/", httponly=True, samesite="lax", secure=is_https(request)
    )


@router.get("/auth/me")
def me(request: Request):
    return user_json(current_user(request))


# ---------------------------------------------------------------------------
# Chats
# ---------------------------------------------------------------------------

def own_chat(con, chat_id, user_id):
    chat = con.execute(
        "SELECT * FROM chats WHERE id = ? AND user_id = ?", (chat_id, user_id)
    ).fetchone()
    if chat is None:
        raise HTTPException(404, "Chat not found")
    return chat


def chat_json(row):
    return {"id": row["id"], "title": row["title"], "updatedAt": row["updated_at"]}


@router.get("/chats")
def list_chats(request: Request):
    user = current_user(request)
    with db() as con:
        rows = con.execute(
            "SELECT * FROM chats WHERE user_id = ? ORDER BY updated_at DESC", (user["id"],)
        ).fetchall()
    return [chat_json(r) for r in rows]


@router.post("/chats")
def create_chat(request: Request):
    user = current_user(request)
    chat = {"id": new_id(), "title": "New chat", "updatedAt": now_ms()}
    with db() as con:
        con.execute(
            "INSERT INTO chats (id, user_id, title, updated_at) VALUES (?, ?, ?, ?)",
            (chat["id"], user["id"], chat["title"], chat["updatedAt"]),
        )
    return chat


def message_json(m, files):
    msg = {"id": m["id"], "role": m["role"], "content": m["content"]}
    if m["thinking"]:
        msg["thinking"] = m["thinking"]
    if m["think_seconds"]:
        msg["thinkSeconds"] = m["think_seconds"]
    if m["model"]:
        msg["model"] = m["model"]
    attached = [media.public(files[i]) for i in json.loads(m["attachments"] or "[]") if i in files]
    if attached:
        msg["attachments"] = attached
    return msg


@router.get("/chats/{chat_id}")
def get_chat(chat_id: str, request: Request):
    user = current_user(request)
    with db() as con:
        chat = own_chat(con, chat_id, user["id"])
        rows = con.execute(
            "SELECT * FROM messages WHERE chat_id = ? ORDER BY created_at, rowid", (chat_id,)
        ).fetchall()
        files = {r["id"]: r for r in con.execute("SELECT * FROM media WHERE chat_id = ?", (chat_id,))}
    return {**chat_json(chat), "messages": [message_json(m, files) for m in rows]}


class RenameBody(BaseModel):
    title: str


@router.patch("/chats/{chat_id}", status_code=204)
def rename_chat(chat_id: str, body: RenameBody, request: Request):
    user = current_user(request)
    title = body.title.strip()[:120]
    with db() as con:
        own_chat(con, chat_id, user["id"])
        if title:
            con.execute("UPDATE chats SET title = ? WHERE id = ?", (title, chat_id))


@router.delete("/chats/{chat_id}", status_code=204)
def delete_chat(chat_id: str, request: Request):
    user = current_user(request)
    with db() as con:
        own_chat(con, chat_id, user["id"])
        media.remove(con, con.execute("SELECT * FROM media WHERE chat_id = ?", (chat_id,)).fetchall())
        con.execute("DELETE FROM chats WHERE id = ?", (chat_id,))


# ---------------------------------------------------------------------------
# Sending a message: streams the model's answer as Server-Sent Events
#   event: status | thinking | token | error      data: {"text": "..."}
#   (status = what happens before the model starts, e.g. "Waiting for Nemotron 3 Ultra")
# ---------------------------------------------------------------------------

@router.get("/models")
def list_models():
    """The models people can pick in the chat box (names only, never keys)."""
    return [*llm.models_public(), translate.public(), *media.models_public()]


class SendBody(BaseModel):
    content: str = ""
    model: str = llm.DEFAULT_MODEL  # "reasoning", "coding", "translation", "image" or "video"
    attachments: list[str] = []  # ids of pictures added in the chat box (one at most)
    target: str | None = None  # Translation: the language picked in the chat box, e.g. "fr"


def sse(event, text="", **extra):
    return f"event: {event}\ndata: {json.dumps({'text': text, **extra})}\n\n"


_END = object()


def close_stream(parts, task=None):
    """Close the model's stream (frees the connection to the provider)."""
    if task is not None and not task.cancelled():
        task.exception()  # a late error after Stop is expected: mark it as seen
    try:
        parts.close()
    except Exception:
        pass


@router.post("/media")
async def upload_media(request: Request):
    """Add a picture: the request body is the file itself (JPEG, PNG or WebP)."""
    user = current_user(request)
    too_big = HTTPException(413, "That picture is too big. Please use one under 10 MB.")
    if int(request.headers.get("content-length") or 0) > media.MAX_UPLOAD_BYTES:
        raise too_big
    data = bytearray()
    async for chunk in request.stream():
        data += chunk
        if len(data) > media.MAX_UPLOAD_BYTES:
            raise too_big
    data = bytes(data)
    mime = media.sniff(data)
    if mime not in media.PICTURE_TYPES:
        raise HTTPException(415, "Please choose a picture (JPEG, PNG or WebP).")
    with db() as con:
        media.cleanup(con)
        if media.uploads_today(con, user["id"]) >= media.UPLOADS_PER_DAY:
            raise HTTPException(429, "You've added a lot of pictures today. Please try again tomorrow.")
        row = media.store(con, user["id"], data, mime, "upload")
    return media.public(row)


@router.get("/media/{media_id}")
def get_media(media_id: str, request: Request):
    """A picture or video: only for the person it belongs to, or the admin."""
    user = current_user(request)
    with db() as con:
        row = con.execute("SELECT * FROM media WHERE id = ?", (media_id,)).fetchone()
    if row is None or (row["user_id"] != user["id"] and user["role"] != "admin"):
        raise HTTPException(404, "Not found")
    path = media.file_path(row)
    if not path.is_file():
        raise HTTPException(404, "Not found")
    return FileResponse(path, media_type=row["mime"], filename=f"mk1-{row['id']}.{media.EXT[row['mime']]}",
                        content_disposition_type="inline",
                        headers={"Cache-Control": "private, max-age=31536000, immutable"})


def model_history(con, chat_id):
    """The chat so far, for Nemotron and Coding. Pictures and videos become words."""
    files = {r["id"]: r for r in con.execute("SELECT * FROM media WHERE chat_id = ?", (chat_id,))}
    history = []
    for m in con.execute(
        "SELECT role, content, attachments FROM messages WHERE chat_id = ? ORDER BY created_at, rowid", (chat_id,)
    ):
        content = m["content"]
        for media_id in json.loads(m["attachments"] or "[]"):
            f = files.get(media_id)
            if f is None:
                continue
            if f["kind"] == "upload":
                note = f"[Picture: {f['description']}]" if f["description"] else "[Picture]"
            else:
                what = "picture" if f["kind"] == "image" else "video"
                note = f"[MK-1 made a {what} from this prompt: {f['prompt'] or 'not saved'}]"
            content = f"{note}\n\n{content}".strip()
        if content:
            history.append({"role": m["role"], "content": content})
    return history


@router.post("/chats/{chat_id}/messages")
async def send_message(chat_id: str, body: SendBody, request: Request):
    user = current_user(request)
    text = body.content.strip()
    model = body.model
    makes_media = model in media.MODELS  # AI Image / AI Video
    translating = model == translate.ID
    if model not in llm.MODELS and not makes_media and not translating:
        raise HTTPException(400, "Unknown model. Please pick one in the chat box.")
    if len(body.attachments) > 1:
        raise HTTPException(400, "Please send one picture at a time.")
    picture = None
    with db() as con:
        chat = own_chat(con, chat_id, user["id"])
        for media_id in body.attachments:
            picture = con.execute(
                "SELECT * FROM media WHERE id = ? AND user_id = ? AND kind = 'upload'", (media_id, user["id"])
            ).fetchone()
            if picture is None or picture["chat_id"] not in (None, chat_id):
                raise HTTPException(400, "That picture isn't available any more. Please add it again.")

    async def stream():
        if not text and picture is None:
            yield sse("error", "Please type a message.")
            return
        problem = (media.config_problem(model) if makes_media else translate.problem() if translating
                   else llm.config_problem(model))
        if problem:
            yield sse("error", problem)
            return

        today = date.today().isoformat()
        with db() as con:
            row = con.execute("SELECT * FROM users WHERE id = ?", (user["id"],)).fetchone()
            used = used_today(row)
            if used >= DAILY_LIMIT:
                yield sse("error", "Daily limit reached.")
                return
            con.execute(
                "UPDATE users SET used_day = ?, used_count = ? WHERE id = ?",
                (today, used + 1, user["id"]),
            )
            history = [] if makes_media or translating else model_history(con, chat_id)
            # The last picture in this chat before this message: AI Image changes it when asked.
            previous = con.execute(
                """SELECT * FROM media WHERE chat_id = ? AND kind IN ('upload', 'image')
                   ORDER BY created_at DESC, rowid DESC LIMIT 1""",
                (chat_id,),
            ).fetchone()
            con.execute(
                "INSERT INTO messages (id, chat_id, role, content, created_at, attachments) VALUES (?, ?, 'user', ?, ?, ?)",
                (new_id(), chat_id, text, now_ms(), json.dumps([picture["id"]]) if picture else None),
            )
            if picture is not None:
                con.execute("UPDATE media SET chat_id = ? WHERE id = ?", (chat_id, picture["id"]))
            title = chat["title"]
            if title == "New chat":
                basis = text or "Picture"
                title = basis[:36] + ("…" if len(basis) > 36 else "")
            con.execute(
                "UPDATE chats SET title = ?, updated_at = ? WHERE id = ?", (title, now_ms(), chat_id)
            )

        def save(data, mime, kind, prompt):
            """Keep a picture or video that AI Image / AI Video made."""
            with db() as con:
                return media.public(media.store(con, user["id"], data, mime, kind, chat_id, prompt))

        def answer_with_picture():
            """Nemotron and Coding can't see: the vision model describes the picture for them."""
            question = text or "What is in this picture?"
            if picture is not None:
                yield "status", "Looking at your picture"
                description = picture["description"] or media.describe(picture)
                with db() as con:
                    con.execute("UPDATE media SET description = ? WHERE id = ?", (description, picture["id"]))
                question = f"[Picture: {description}]\n\n{question}"
            yield from llm.stream_chat([*history, {"role": "user", "content": question}], model)

        request_started = time.monotonic()
        started = None  # when the first thinking or answer piece arrives (not the queue wait)
        think_seconds = None
        thinking, answer, made = [], [], []
        failed = False
        parts = (media.make(model, text, picture, previous, save) if makes_media
                 else translate.run(text, body.target, picture) if translating else answer_with_picture())
        pending = None  # the piece being read right now
        try:
            while True:
                # The model clients block, so read each piece in a worker thread.
                if pending is None:
                    pending = asyncio.ensure_future(anyio.to_thread.run_sync(next, parts, _END))
                done, _ = await asyncio.wait({pending}, timeout=KEEPALIVE_SECONDS)
                if not done:
                    # The model is still quiet (thinking). A comment line keeps proxies
                    # and phones from closing a connection that looks idle.
                    yield ": keep-alive\n\n"
                    continue
                item, pending = pending.result(), None
                if item is _END:
                    break
                kind, piece = item
                if kind == "status":
                    # e.g. "Waiting for Nemotron 3 Ultra" or "Creating your picture"
                    yield sse("status", piece)
                    continue
                if kind == "media":
                    # A picture or video AI Image / AI Video made (already saved)
                    made.append(piece["id"])
                    think_seconds = max(1, round(time.monotonic() - request_started))
                    yield sse("media", media=piece)
                    continue
                if started is None:
                    started = time.monotonic()  # the model is working now: count thinking from here
                if kind == "thinking":
                    thinking.append(piece)
                    yield sse("thinking", piece)
                else:
                    if think_seconds is None:
                        think_seconds = max(1, round(time.monotonic() - started))
                    answer.append(piece)
                    yield sse("token", piece)
            if not answer and not made:
                # It happens now and then: the model thinks, then stops without an answer.
                failed = True
                yield sse("error", "The model stopped before writing an answer. Please send your message again.")
        except media.MediaError as exc:  # pictures, videos, translation: already in plain words
            failed = True
            logger.warning("%s: %s", model, exc)
            yield sse("error", str(exc))
        except Exception as exc:  # errors from the model provider
            failed = True
            llm.log_error(exc)
            yield sse("error", llm.friendly_error(exc, model) if model in llm.MODELS
                      else "Something went wrong. Please try again.")
        finally:
            # Runs on success, on error, and when the user presses Stop.
            if pending is not None and not pending.done():
                # Stop was pressed while a piece was still on its way: close the
                # model's stream as soon as that read finishes.
                pending.add_done_callback(lambda task: close_stream(parts, task))
            else:
                close_stream(parts)
            with db() as con:
                if answer or made:
                    con.execute(
                        """INSERT INTO messages (id, chat_id, role, content, thinking, think_seconds, created_at,
                                                 model, attachments)
                           VALUES (?, ?, 'assistant', ?, ?, ?, ?, ?, ?)""",
                        (new_id(), chat_id, "".join(answer), "".join(thinking) or None,
                         think_seconds or max(1, round(time.monotonic() - (started or time.monotonic()))),
                         now_ms(), model, json.dumps(made) if made else None),
                    )
                    con.execute("UPDATE chats SET updated_at = ? WHERE id = ?", (now_ms(), chat_id))
                elif failed:
                    # The model never answered: don't count it against today's limit.
                    con.execute(
                        "UPDATE users SET used_count = MAX(used_count - 1, 0) WHERE id = ? AND used_day = ?",
                        (user["id"], today),
                    )

    return StreamingResponse(
        stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


# ---------------------------------------------------------------------------
# Usage
# ---------------------------------------------------------------------------

@router.get("/usage")
def usage(request: Request):
    user = current_user(request)
    return {"used": used_today(user), "limit": DAILY_LIMIT, "resetsAt": "12:00 AM"}


# ---------------------------------------------------------------------------
# Admin
# ---------------------------------------------------------------------------

def last_seen_map(con):
    """username -> time of their last good sign-in."""
    return dict(con.execute("SELECT username, MAX(at) FROM logins WHERE ok = 1 GROUP BY username").fetchall())


def admin_user_json(row, last_seen):
    """An account as the admin sees it: who, when and how they joined, last sign-in."""
    return {
        **user_json(row),
        "createdAt": row["created_at"],
        "joinedVia": row["joined_via"],
        "inviteCode": row["invite_code"],
        "lastSeen": last_seen.get(login_name(row["username"])),
    }


def friend_account(con, user_id):
    """A non-admin account the admin may change or delete. Raises 404/400."""
    row = con.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    if row is None:
        raise HTTPException(404, "That account doesn't exist any more.")
    if row["role"] == "admin":
        raise HTTPException(400, "The admin account is set in backend/.env, not here.")
    return row


@router.get("/admin/users")
def admin_users(request: Request):
    current_user(request, admin=True)
    with db() as con:
        rows = con.execute(
            "SELECT * FROM users ORDER BY role = 'admin' DESC, created_at DESC"
        ).fetchall()
        seen = last_seen_map(con)
    return [admin_user_json(r, seen) for r in rows]


class NewUserBody(BaseModel):
    username: str
    password: str = ""  # empty: make an easy one


@router.post("/admin/users")
def admin_create_user(body: NewUserBody, request: Request):
    current_user(request, admin=True)
    password = body.password.strip() or make_password()
    with db() as con:
        try:
            row = add_user(con, body.username.strip(), password, "added")
        except ValueError as exc:
            raise HTTPException(400, str(exc))
    # The password goes back once, so the admin can send it to their friend.
    return {"user": admin_user_json(row, {}), "password": password}


class PasswordBody(BaseModel):
    password: str = ""  # empty: make an easy one


@router.post("/admin/users/{user_id}/password")
def admin_set_password(user_id: str, body: PasswordBody, request: Request):
    current_user(request, admin=True)
    password = body.password.strip() or make_password()
    if len(password) < 6:
        raise HTTPException(400, "Password must be at least 6 characters.")
    with db() as con:
        row = friend_account(con, user_id)
        set_password(con, row["id"], password)  # also logs them out everywhere
    return {"password": password}


@router.delete("/admin/users/{user_id}", status_code=204)
def admin_delete_user(user_id: str, request: Request):
    current_user(request, admin=True)
    with db() as con:
        row = friend_account(con, user_id)
        # Their chats, messages and sessions are deleted with them (ON DELETE CASCADE);
        # their picture and video files are deleted here.
        media.remove(con, con.execute("SELECT * FROM media WHERE user_id = ?", (row["id"],)).fetchall())
        con.execute("DELETE FROM users WHERE id = ?", (row["id"],))


class ToggleBody(BaseModel):
    active: bool


@router.patch("/admin/users/{user_id}", status_code=204)
def admin_toggle_user(user_id: str, body: ToggleBody, request: Request):
    current_user(request, admin=True)
    with db() as con:
        row = friend_account(con, user_id)
        con.execute("UPDATE users SET active = ? WHERE id = ?", (int(body.active), row["id"]))
        if not body.active:
            con.execute("DELETE FROM sessions WHERE user_id = ?", (row["id"],))


@router.get("/admin/logins")
def admin_logins(request: Request):
    current_user(request, admin=True)
    with db() as con:
        rows = con.execute("SELECT * FROM logins ORDER BY at DESC LIMIT 200").fetchall()
    return [
        {"id": r["id"], "username": r["username"], "at": r["at"], "device": r["device"], "ok": bool(r["ok"])}
        for r in rows
    ]
