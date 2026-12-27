"""
media.py - pictures and videos in MK-1.

Uploads
    People add a picture in the chat box (JPEG, PNG or WebP; the browser shrinks
    it first). We check from its first bytes that it really is a picture, keep
    the file in MEDIA_DIR and note in the database who owns it. Only the owner,
    or the admin, can open it.

Models that make pictures and videos (they show up in the model picker):
    "image"  AI Image: FLUX.2 klein on NVIDIA. NVIDIA's free FLUX only edits its
             own sample pictures, so "change my picture" works like this: a
             vision model looks at the picture (uploaded now, or the last one in
             this chat) and writes a prompt that recreates it with the change,
             then FLUX makes a new picture from that prompt.
    "video"  AI Video: Cosmos 3 Nano on NVIDIA. Shown as not available until
             NVIDIA turns it on for the key (checked every 10 minutes).

The same vision model lets Nemotron and Coding "see" a picture: it describes
the picture (copying any text in it) and the description goes with the question.
"""

import base64
import json
import logging
import os
import secrets
import struct
import threading
import time
import urllib.error
import urllib.request
from concurrent.futures import FIRST_COMPLETED, ThreadPoolExecutor, wait
from pathlib import Path

import openai
from openai import OpenAI

import llm

HERE = Path(__file__).resolve().parent
MEDIA_DIR = Path(os.getenv("MK1_MEDIA_DIR") or HERE / "media")
MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # the browser shrinks pictures to well under this
UPLOADS_PER_DAY = 30  # per person
UNSENT_HOURS = 24  # pictures added in the chat box but never sent are deleted after this

VIDEO_URL = os.getenv("VIDEO_URL") or "https://ai.api.nvidia.com/v1/cosmos/nvidia/cosmos3-nano"
VIDEO_API_KEY = os.getenv("VIDEO_API_KEY") or ""
IMAGE_URL = os.getenv("IMAGE_URL") or "https://ai.api.nvidia.com/v1/genai/black-forest-labs/flux.2-klein-4b"
IMAGE_API_KEY = os.getenv("IMAGE_API_KEY") or VIDEO_API_KEY or llm.LLM_API_KEY
VISION_BASE_URL = os.getenv("VISION_BASE_URL") or llm.LLM_BASE_URL
VISION_MODEL = os.getenv("VISION_MODEL") or "nvidia/nemotron-3.5-super-vl-120b-a12b"
VISION_API_KEY = os.getenv("VISION_API_KEY") or IMAGE_API_KEY

PICTURE_TYPES = {"image/jpeg", "image/png", "image/webp"}
EXT = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "video/mp4": "mp4"}

logger = logging.getLogger("nemotron-chat")


class MediaError(Exception):
    """A problem to show in the chat, in plain words."""

    def __init__(self, message, status=None, detail=""):
        super().__init__(message)
        self.status = status  # the HTTP status NVIDIA answered with, if any
        self.detail = detail  # what NVIDIA said (for the log)


# ---------------------------------------------------------------------------
# Files
# ---------------------------------------------------------------------------

def sniff(data):
    """The real type of a file, from its first bytes (never trust the name or the browser)."""
    if data[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    if data[4:8] == b"ftyp":
        return "video/mp4"
    return None


def picture_size(data, mime):
    """(width, height) from the file's header, or (None, None)."""
    try:
        if mime == "image/png":
            return struct.unpack(">II", data[16:24])
        if mime == "image/webp":
            chunk = data[12:16]
            if chunk == b"VP8 ":
                w, h = struct.unpack("<HH", data[26:30])
                return w & 0x3FFF, h & 0x3FFF
            if chunk == b"VP8L":
                b = data[21:25]
                return 1 + (((b[1] & 0x3F) << 8) | b[0]), 1 + (((b[3] & 0x0F) << 10) | (b[2] << 2) | (b[1] >> 6))
            if chunk == b"VP8X":
                return 1 + int.from_bytes(data[24:27], "little"), 1 + int.from_bytes(data[27:30], "little")
        if mime == "image/jpeg":
            i = 2
            while i + 9 < len(data):
                if data[i] != 0xFF:
                    i += 1
                    continue
                marker = data[i + 1]
                if marker == 0xFF:
                    i += 1
                    continue
                if marker in (0xD8, 0x01) or 0xD0 <= marker <= 0xD7:
                    i += 2
                    continue
                if 0xC0 <= marker <= 0xCF and marker not in (0xC4, 0xC8, 0xCC):
                    h, w = struct.unpack(">HH", data[i + 5:i + 9])
                    return w, h
                i += 2 + struct.unpack(">H", data[i + 2:i + 4])[0]
    except (struct.error, IndexError):
        pass
    return None, None


def file_path(row):
    return MEDIA_DIR / f"{row['id']}.{EXT[row['mime']]}"


def public(row):
    """What the browser gets to know about a file."""
    return {"id": row["id"], "url": f"/api/media/{row['id']}", "kind": row["kind"], "mime": row["mime"],
            "width": row["width"], "height": row["height"]}


def store(con, user_id, data, mime, kind, chat_id=None, prompt=None):
    """Save a file and return its database row. kind: 'upload', 'image' or 'video'."""
    media_id = secrets.token_hex(8)
    width, height = picture_size(data, mime) if mime in PICTURE_TYPES else (None, None)
    MEDIA_DIR.mkdir(parents=True, exist_ok=True)
    (MEDIA_DIR / f"{media_id}.{EXT[mime]}").write_bytes(data)
    con.execute(
        """INSERT INTO media (id, user_id, chat_id, kind, mime, width, height, size, prompt, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (media_id, user_id, chat_id, kind, mime, width, height, len(data), prompt, int(time.time() * 1000)),
    )
    return con.execute("SELECT * FROM media WHERE id = ?", (media_id,)).fetchone()


def remove(con, rows):
    """Delete these files and their rows."""
    for row in rows:
        try:
            file_path(row).unlink(missing_ok=True)
        except OSError as exc:
            logger.warning("Could not delete media %s: %s", row["id"], exc)
        con.execute("DELETE FROM media WHERE id = ?", (row["id"],))


def cleanup(con):
    """Pictures added in the chat box but never sent: delete them after a day."""
    cutoff = int(time.time() * 1000) - UNSENT_HOURS * 3600 * 1000
    remove(con, con.execute("SELECT * FROM media WHERE chat_id IS NULL AND created_at < ?", (cutoff,)).fetchall())


def uploads_today(con, user_id):
    since = int(time.time() * 1000) - 24 * 3600 * 1000
    return con.execute(
        "SELECT COUNT(*) FROM media WHERE user_id = ? AND kind = 'upload' AND created_at > ?", (user_id, since)
    ).fetchone()[0]


def data_uri(row):
    return f"data:{row['mime']};base64," + base64.b64encode(file_path(row).read_bytes()).decode()


# ---------------------------------------------------------------------------
# Talking to NVIDIA (the API keys are never printed or logged)
# ---------------------------------------------------------------------------

def _http_message(code, detail):
    text = detail.lower()
    if code in (401, 403):
        return "The API key for this model isn't accepted. Check it in backend/.env."
    if code in (404, 410):
        return "NVIDIA hasn't turned this model on for our API key yet."
    if code == 422 and any(w in text for w in ("safety", "content", "nsfw", "refus", "moderat")):
        return "NVIDIA's safety filter stopped that. Try asking for something different."
    if code == 422:
        return "NVIDIA couldn't make that. Try describing it differently."
    if code == 429:
        return "Too many requests right now. Please wait a minute and try again."
    if code >= 500:
        return "NVIDIA's servers are busy right now. Please try again in a minute."
    return f"NVIDIA answered with an error ({code}). Please try again."


def _post(url, key, body, timeout, quiet=False):
    req = urllib.request.Request(url, data=json.dumps(body).encode(), method="POST", headers={
        "Authorization": f"Bearer {key}", "Content-Type": "application/json", "Accept": "application/json",
    })
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read())
    except urllib.error.HTTPError as exc:
        detail = exc.read()[:500].decode("utf-8", "replace")
        if not quiet:
            logger.error("%s answered HTTP %s: %s", url, exc.code, detail)
        raise MediaError(_http_message(exc.code, detail), exc.code, detail) from None
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        if not quiet:
            logger.error("%s failed: %s", url, exc)
        raise MediaError("NVIDIA didn't answer in time. Please try again.", detail=str(exc)) from None


_vision_client = None


def _vision(content, max_tokens=2000):
    """Ask the vision model; content is a list of text / image_url parts."""
    global _vision_client
    if _vision_client is None:
        _vision_client = OpenAI(base_url=VISION_BASE_URL, api_key=VISION_API_KEY or "not-set", max_retries=0,
                                timeout=openai.Timeout(120.0, connect=10.0))
    for attempt in (1, 2):
        try:
            r = _vision_client.chat.completions.create(
                model=VISION_MODEL, max_tokens=max_tokens, messages=[{"role": "user", "content": content}])
            break
        except openai.APIStatusError as exc:
            logger.warning("Vision model: HTTP %s", exc.status_code)
            if attempt == 1 and llm._busy(exc):
                time.sleep(3)
                continue
            if llm._busy(exc):
                raise MediaError("The picture reader is busy right now. Please try again in a minute.") from None
            raise MediaError(f"The picture reader answered with an error ({exc.status_code}).") from None
        except openai.APIConnectionError:
            raise MediaError("Couldn't reach the picture reader. Please try again.") from None
    text = (r.choices[0].message.content or "").strip()
    if not text:
        raise MediaError("The picture reader gave no answer. Please try again.")
    return text


def _image_part(row):
    return {"type": "image_url", "image_url": {"url": data_uri(row)}}


DESCRIBE = (
    "Describe this picture for someone who can't see it, so they can answer questions about it: "
    "what it shows (objects, people, setting, colours, layout). Copy any text, code or numbers in it "
    "exactly. Under 200 words."
)


def describe(row):
    """A description of an uploaded picture, for Nemotron and Coding."""
    return _vision([{"type": "text", "text": DESCRIBE}, _image_part(row)])


REWRITE_PICTURE = (
    "Write a prompt for an image generator that recreates this picture with this change: \"{ask}\". "
    "Keep the subject, composition, camera angle and style the same unless the change says otherwise. "
    "If the request has nothing to do with the picture, write a prompt for the request instead. "
    "One paragraph, under 80 words. Reply with the prompt only."
)
REWRITE_PROMPT = (
    "An image generator made a picture from this prompt: \"{previous}\". The user now asks: \"{ask}\". "
    "If that is a change to the picture, write the full new prompt with the change applied, keeping "
    "everything else. If it is a new, unrelated request, write a prompt for it instead. "
    "One paragraph, under 80 words. Reply with the prompt only."
)


def _size_for(width, height):
    """Output size that matches the shape of the picture we start from."""
    if width and height:
        if width > height * 1.2:
            return 1216, 832
        if height > width * 1.2:
            return 832, 1216
    return 1024, 1024


# NVIDIA's free FLUX usually answers in about 5 seconds, but a request can also sit in its queue
# for minutes, or fail with "busy". So when no picture has come after IMAGE_HEDGE_SECONDS we ask
# again alongside the first request (up to IMAGE_MAX_REQUESTS in all), and take whichever picture
# comes first. A failure that asking again can't fix (bad key, safety filter) ends it at once.
IMAGE_HEDGE_SECONDS = 20
IMAGE_RETRY_SECONDS = 3  # after a quick "busy" answer
IMAGE_MAX_REQUESTS = 4
IMAGE_DEADLINE_SECONDS = 180
_GIVE_UP = {400, 401, 403, 404, 410, 413, 422}
_POOL = ThreadPoolExecutor(max_workers=32, thread_name_prefix="mk1-media")


def _picture_from(out):
    """(bytes, mime) from FLUX's answer."""
    art = (out.get("artifacts") or [{}])[0]
    reason = str(art.get("finishReason") or "SUCCESS").upper()
    if reason != "SUCCESS" or not art.get("base64"):
        if any(w in reason for w in ("FILTER", "SAFETY", "CONTENT", "NSFW")):
            raise MediaError("NVIDIA's safety filter stopped that picture. Try asking for something different.", 422)
        raise MediaError("NVIDIA couldn't make that picture. Please try again.", detail=f"finishReason {reason}")
    data = base64.b64decode(art["base64"])
    mime = sniff(data)
    if mime not in PICTURE_TYPES:
        raise MediaError("NVIDIA sent back something that isn't a picture. Please try again.", detail=str(mime))
    return data, mime


def make_picture(prompt, width=1024, height=1024):
    """FLUX.2 klein on NVIDIA. Yields ("status", text) while it waits; returns (bytes, mime)."""
    body = {"prompt": prompt[:2000], "width": width, "height": height, "steps": 4}
    began = time.monotonic()
    deadline = began + IMAGE_DEADLINE_SECONDS
    running, asked, error = {}, 0, None  # running: future -> which request it is
    next_ask = began
    while True:
        now = time.monotonic()
        if asked < IMAGE_MAX_REQUESTS and now >= next_ask and deadline - now > 15:
            if asked == 1:
                yield "status", "The picture model is busy. Asking again"
            elif asked > 1:
                yield "status", "Still waiting for the picture model. This can take a few minutes"
            asked += 1
            running[_POOL.submit(_post, IMAGE_URL, IMAGE_API_KEY, body, deadline - now, True)] = asked
            next_ask = now + IMAGE_HEDGE_SECONDS
        can_ask = asked < IMAGE_MAX_REQUESTS and deadline - now > 15
        if not running:
            if not can_ask:
                break
            time.sleep(max(0.0, next_ask - now))
            continue
        until = min(next_ask, deadline) if can_ask else deadline
        done, _ = wait(running, timeout=max(0.05, until - now), return_when=FIRST_COMPLETED)
        for future in done:
            which = running.pop(future)
            try:
                picture = _picture_from(future.result())
                logger.info("AI Image: picture after %.0f s (request %s of %s)", time.monotonic() - began, which, asked)
                return picture
            except MediaError as exc:
                logger.warning("AI Image: request %s of %s failed after %.0f s: %s %s", which, asked,
                               time.monotonic() - began, exc.status or "", exc.detail or exc)
                error = exc
                if exc.status in _GIVE_UP:
                    raise
                next_ask = min(next_ask, time.monotonic() + IMAGE_RETRY_SECONDS)  # failed quickly: ask again soon
        if time.monotonic() >= deadline:
            break
    if error is not None and error.status == 429:
        raise error
    raise MediaError("NVIDIA's picture model is very busy right now. Please try again in a minute.", 503)


def make_video(prompt, picture=None):
    """Cosmos 3 Nano on NVIDIA: about 5 seconds of video, returns (bytes, mime).
    Written from NVIDIA's API reference; NVIDIA hadn't turned the model on for our key yet."""
    shape = "16_9"
    if picture is not None and picture["width"] and picture["height"]:
        w, h = picture["width"], picture["height"]
        shape = "16_9" if w > h * 1.2 else "9_16" if h > w * 1.2 else "1_1"
    body = {"resolution": f"480_{shape}", "num_frames": 121, "fps": 24}
    if picture is not None:
        body.update(model_mode="image2video", input_reference=data_uri(picture))
        if prompt:
            body["prompt"] = prompt
    else:
        body.update(model_mode="text2video", prompt=prompt)
    out = _post(VIDEO_URL, VIDEO_API_KEY, body, timeout=900)
    if not out.get("b64_video"):
        raise MediaError("NVIDIA didn't send a video back. Please try again.")
    data = base64.b64decode(out["b64_video"])
    if sniff(data) != "video/mp4":
        raise MediaError("NVIDIA sent back something that isn't a video. Please try again.")
    return data, "video/mp4"


# AI Video shows up as ready only once NVIDIA has turned Cosmos on for the key.
_video = {"ok": False, "checked": 0.0, "running": False}
_video_lock = threading.Lock()
VIDEO_CHECK_SECONDS = 600


def _check_video():
    """An empty request: 422 (fields missing) means the model is there, 404/410 means it isn't."""
    try:
        _post(VIDEO_URL, VIDEO_API_KEY, {}, timeout=20, quiet=True)
        ok = True
    except MediaError as exc:
        ok = exc.status in (400, 422) if exc.status else _video["ok"]
    with _video_lock:
        changed = ok != _video["ok"]
        _video.update(ok=ok, checked=time.monotonic(), running=False)
    if changed or not ok:
        logger.info("AI Video (Cosmos): %s", "available" if ok else "NVIDIA hasn't turned it on for this key yet")


def video_available():
    with _video_lock:
        due = not _video["running"] and time.monotonic() - _video["checked"] > VIDEO_CHECK_SECONDS
        if due:
            _video["running"] = True
    if due:
        threading.Thread(target=_check_video, daemon=True).start()
    return _video["ok"]


# ---------------------------------------------------------------------------
# The models
# ---------------------------------------------------------------------------

class MediaModel:
    def __init__(self, id, name, description, kind, api_key, env_prefix, available=None):
        self.id, self.name, self.description, self.kind = id, name, description, kind
        self.api_key, self.env_prefix, self.available = api_key, env_prefix, available

    def problem(self):
        if not self.api_key or "your-key-here" in self.api_key:
            return f"{self.env_prefix}_API_KEY is not set. Put the API key in backend/.env, then restart the backend."
        if self.available and not self.available():
            return f"{self.name} isn't available yet: NVIDIA hasn't turned it on for our API key."
        return None

    def public(self):
        return {"id": self.id, "name": self.name, "description": self.description,
                "ready": self.problem() is None, "kind": self.kind}


MODELS = {
    "image": MediaModel("image", os.getenv("IMAGE_NAME") or "AI Image",
                        os.getenv("IMAGE_DESCRIPTION") or "Creates pictures from your words, or from a picture you add",
                        "image", IMAGE_API_KEY, "IMAGE"),
    "video": MediaModel("video", os.getenv("VIDEO_NAME") or "AI Video",
                        os.getenv("VIDEO_DESCRIPTION") or "Makes short videos from your words or a picture",
                        "video", VIDEO_API_KEY, "VIDEO", available=lambda: bool(VIDEO_API_KEY) and video_available()),
}


def models_public():
    return [m.public() for m in MODELS.values()]


def config_problem(model):
    return MODELS[model].problem()


def make(model, ask, picture, previous, save):
    """
    Make a picture or a video for the chat, yielding what the chat shows:
        ("status", "Creating your picture")  while working
        ("thinking", prompt)                 the prompt that was used (under "Made in N seconds")
        ("media", {...})                     the new file, from save()
    picture   the picture sent with this message (a media row), or None
    previous  the last picture in this chat (a media row), or None: "make it darker" changes it
    save      save(data, mime, kind, prompt) stores the file and returns its public JSON
    """
    if model == "video":
        yield "status", "Creating your video. This can take a few minutes"
        data, mime = make_video(ask, picture)
        yield "media", save(data, mime, "video", ask or None)
        return

    if picture is None and previous is not None and previous["kind"] == "upload":
        picture = previous  # an earlier upload in this chat: change that one
    start_from = picture or previous
    prompt = ask
    if picture is not None:
        yield "status", "Looking at your picture"
        prompt = _vision([{"type": "text", "text": REWRITE_PICTURE.format(ask=ask or "make a fresh version of it")},
                          _image_part(picture)])
    elif previous is not None and previous["prompt"] and ask:
        yield "status", "Working out your change"
        prompt = _vision([{"type": "text", "text": REWRITE_PROMPT.format(previous=previous["prompt"], ask=ask)}])
    yield "status", "Creating your picture"
    width, height = _size_for(start_from["width"], start_from["height"]) if start_from is not None else (1024, 1024)
    data, mime = yield from make_picture(prompt, width, height)
    yield "thinking", prompt
    yield "media", save(data, mime, "image", prompt)
