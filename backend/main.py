"""
main.py - the FastAPI web server.

Endpoints:
    GET  /api/health  -> {"status": "ok", "model": "<model name>"}
    POST /api/chat    -> streams the reply back as Server-Sent Events (SSE)

Run it (from the backend folder):
    uvicorn main:app --reload --port 8000
"""

import json
import logging
from typing import Literal

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

import llm
import mk1

logging.basicConfig(level=logging.INFO, format="%(levelname)s:     %(message)s")
logger = logging.getLogger("nemotron-chat")

# Helpful startup line. Note: we only say whether the key is set, never the key itself.
logger.info(
    "Model: %s | Base URL: %s | API key: %s",
    llm.LLM_MODEL,
    llm.LLM_BASE_URL,
    "set" if llm.LLM_API_KEY else "NOT SET (see README)",
)

app = FastAPI(title="Nemotron Chat")

# Allow the Vite dev server (the React app) to call this API from the browser.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,  # MK-1 logs in with a cookie
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["Content-Type"],
)

# MK-1 website API: logins, saved chats, daily limits, admin (see mk1.py).
mk1.init_db()
app.include_router(mk1.router)


# ---------------------------------------------------------------------------
# Request shapes (FastAPI checks incoming JSON against these automatically)
# ---------------------------------------------------------------------------

class ChatMessage(BaseModel):
    # Only "user" and "assistant" are accepted. The system prompt is added
    # by the server, so the browser can't replace it.
    role: Literal["user", "assistant"]
    content: str


class ChatRequest(BaseModel):
    messages: list[ChatMessage] = Field(min_length=1)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def sse(event_type, content=""):
    """
    Format one Server-Sent Event.
    Every event is a line `data: {...json...}` followed by a blank line.
    event_type is one of: "thinking", "answer", "error", "done".
    """
    payload = json.dumps({"type": event_type, "content": content})
    return f"data: {payload}\n\n"


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------

@app.get("/api/health")
def health():
    return {"status": "ok", "model": llm.LLM_MODEL}


@app.post("/api/chat")
def chat(request: ChatRequest):
    history = [message.model_dump() for message in request.messages]

    def event_stream():
        # Stop early with a clear message if .env is not set up yet.
        problem = llm.config_problem()
        if problem:
            yield sse("error", problem)
            return

        try:
            for kind, text in llm.stream_chat(history):
                yield sse(kind, text)  # kind is "thinking" or "answer"
            yield sse("done")
        except Exception as exc:
            # The answer has already started streaming (HTTP 200 was sent),
            # so we report problems as an "error" event instead of crashing.
            llm.log_error(exc)
            yield sse("error", llm.friendly_error(exc))

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",  # don't cache a live stream
            "X-Accel-Buffering": "no",    # stop proxies (e.g. nginx) from buffering it
        },
    )
