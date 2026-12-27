"""
llm.py - everything that talks to the language models lives here.

The official `openai` package can talk to ANY OpenAI-compatible server
(NVIDIA, OpenRouter, Ollama, ...). We only change the base_url and model name.

MK-1 has more than one model; people pick one in the chat box:
    "reasoning"  the main model           LLM_*    settings in backend/.env
    "coding"     the model for code       CODING_* settings in backend/.env
Each has its own API key, model name and instructions (system prompt).
"""

import itertools
import logging
import os
import time
from concurrent.futures import FIRST_COMPLETED, ThreadPoolExecutor, wait

import openai
from dotenv import load_dotenv
from openai import OpenAI

# ---------------------------------------------------------------------------
# Configuration (read from backend/.env)
# ---------------------------------------------------------------------------

# Load the .env file that sits next to this file, so it works no matter
# which folder you start uvicorn from.
load_dotenv(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".env"))

LLM_BASE_URL = os.getenv("LLM_BASE_URL") or "https://integrate.api.nvidia.com/v1"
LLM_API_KEY = os.getenv("LLM_API_KEY") or ""
LLM_MODEL = os.getenv("LLM_MODEL") or "nvidia/nemotron-3-ultra-550b-a55b"

SYSTEM_PROMPT = (
    "You are a helpful assistant. Keep every answer short and to the point:\n"
    "- Start with the direct answer in the first sentence.\n"
    "- Add only what really helps: at most 5 short bullet points, or one small example.\n"
    "- Stay under about 120 words. No introductions, no repeating the question, no long summaries.\n"
    "- For math or logic: the answer, then one line showing how.\n"
    "- For code: the code, then at most 2 sentences of explanation.\n"
    "- Write more only when the user asks for detail, a full document or step-by-step instructions.\n"
    "When the user asks for a diagram, project structure, flowchart or hierarchy, reply with a "
    "Mermaid code block (```mermaid ... ```)."
)

CODING_PROMPT = (
    "You are MK-1 Coding, an expert software engineer who helps people write, fix, "
    "explain and test code.\n"
    "- Put code in fenced blocks with the language name (```python ... ```).\n"
    "- Give complete code that runs, not fragments, unless the user asks for a small change.\n"
    "- When fixing a bug, say in one or two sentences what caused it, then show the fixed code.\n"
    "- When asked to test code, walk through it with example inputs, show the expected "
    "output, and point out edge cases and bugs. Suggest unit tests when they help.\n"
    "- Keep it short: code first, then at most 3 short bullet points or 2 sentences. Stay under "
    "about 100 words of text (code does not count). No introductions or summaries.\n"
    "- For questions that are not about code, answer in 1 to 3 sentences.\n"
    "- Ask one short question if the request is unclear."
)

RETRY_DELAY_SECONDS = 3
# Once the backup model is asked, keep asking the main model this many more times
# while the backup waits in its own queue: whichever starts first answers.
EXTRA_TRIES_WITH_BACKUP = 4

# Requests to the models wait in these threads, so the backup and a new try of the
# main model can both be in NVIDIA's queue at the same time.
_POOL = ThreadPoolExecutor(max_workers=32, thread_name_prefix="mk1-model")

# Readable names for the status line in the chat ("Waiting for Nemotron 3 Ultra").
# A model that is not listed shows its id without the company part.
LABELS = {
    "nvidia/nemotron-3-ultra-550b-a55b": "Nemotron 3 Ultra",
    "minimaxai/minimax-m3.1-flash": "MiniMax M3.1 Flash",
}


def label(model_id):
    return LABELS.get(model_id) or model_id.split("/")[-1]

logger = logging.getLogger("nemotron-chat")


def _number(name):
    value = (os.getenv(name) or "").strip()
    return int(value) if value.isdigit() else None


class Model:
    """One model people can pick: where it lives, its key, and its instructions."""

    def __init__(self, id, name, description, base_url, api_key, model, prompt,
                 env_prefix, reasoning_effort=None, max_tokens=None, fallback=None, tries=1):
        self.id = id
        self.name = name
        self.description = description
        self.base_url = base_url
        self.api_key = api_key
        self.model = model
        self.fallback = fallback  # a second model, used when the first one is busy
        self.tries = max(1, tries)  # how many times to ask the main model before giving up on it
        self.prompt = prompt
        self.env_prefix = env_prefix  # "LLM" or "CODING": names the .env settings in messages
        self.reasoning_effort = reasoning_effort
        self.max_tokens = max_tokens
        self._client = None

    @property
    def client(self):
        # - max_retries=0: the SDK would normally retry on its own. We do our own
        #   simple rule instead (see _open_stream): try again when the model is busy.
        # - timeout: 10 s to connect, up to 5 min for the model (big models can be
        #   slow to start answering).
        # - The API key is handed to the client and NEVER printed or logged.
        if self._client is None:
            self._client = OpenAI(
                base_url=self.base_url,
                api_key=self.api_key or "not-set",  # config_problem() stops requests without a key
                max_retries=0,
                timeout=openai.Timeout(300.0, connect=10.0),
            )
        return self._client

    def problem(self):
        """A friendly message if this model's .env settings are incomplete, else None."""
        # Also catch the placeholder value copied from .env.example.
        if not self.api_key or "your-key-here" in self.api_key:
            return (
                f"{self.env_prefix}_API_KEY is not set. Put the API key in backend/.env, "
                "then restart the backend."
            )
        return None

    def public(self):
        """What the browser may know about this model (never the key)."""
        return {"id": self.id, "name": self.name, "description": self.description,
                "ready": self.problem() is None, "kind": "chat"}


MODELS = {
    "reasoning": Model(
        "reasoning",
        os.getenv("LLM_NAME") or "Nemotron 3 Ultra",
        os.getenv("LLM_DESCRIPTION") or "Thinks it through. For questions, ideas and everyday tasks",
        LLM_BASE_URL, LLM_API_KEY, LLM_MODEL, SYSTEM_PROMPT, "LLM",
        os.getenv("LLM_REASONING_EFFORT") or None, _number("LLM_MAX_TOKENS"),
        tries=_number("LLM_TRIES") or 2,
    ),
    "coding": Model(
        "coding",
        os.getenv("CODING_NAME") or "Coding",
        os.getenv("CODING_DESCRIPTION") or "Writes, fixes, explains and tests code",
        os.getenv("CODING_BASE_URL") or LLM_BASE_URL,
        os.getenv("CODING_API_KEY") or "",
        os.getenv("CODING_MODEL") or LLM_MODEL,
        CODING_PROMPT, "CODING",
        os.getenv("CODING_REASONING_EFFORT") or None, _number("CODING_MAX_TOKENS"),
        os.getenv("CODING_FALLBACK_MODEL") or None,
        tries=_number("CODING_TRIES") or 2,
    ),
}
DEFAULT_MODEL = "reasoning"
client = MODELS[DEFAULT_MODEL].client  # kept for older code that used one shared client


def models_public():
    return [m.public() for m in MODELS.values()]


def config_problem(model=DEFAULT_MODEL):
    """Return a friendly message if the .env setup is incomplete, else None."""
    return MODELS[model].problem()


# ---------------------------------------------------------------------------
# Streaming a chat reply
# ---------------------------------------------------------------------------

def _busy(exc):
    """429 (too many requests) or 503 (NVIDIA's free queue is full): worth one retry."""
    return isinstance(exc, openai.RateLimitError) or (
        isinstance(exc, openai.APIStatusError) and exc.status_code == 503
    )


def _create(m, model_name, messages):
    options = {}
    if m.reasoning_effort:  # also for the backup: "low" makes MiniMax answer in ~10 s instead of ~50 s
        options["reasoning_effort"] = m.reasoning_effort
    if m.max_tokens:
        options["max_tokens"] = m.max_tokens
    return m.client.chat.completions.create(model=model_name, messages=messages, stream=True, **options)


def _start(m, name, messages, delay=0):
    """Open a stream and wait for its first piece: that is when the model has really started."""
    if delay:
        time.sleep(delay)
    stream = _create(m, name, messages)
    chunks = iter(stream)
    try:
        first = next(chunks)
    except StopIteration:
        return name, stream, iter(())
    except BaseException:
        stream.close()
        raise
    return name, stream, itertools.chain([first], chunks)


def _close_later(future):
    """Close a stream we no longer need, as soon as its request finishes."""
    def done(f):
        if not f.cancelled() and f.exception() is None:
            f.result()[1].close()
    future.add_done_callback(done)


def _open_stream(m, messages):
    """
    Start the model and return (model id, stream, chunks), yielding ("status", text)
    lines for the chat on the way (call it with `yield from`).

    NVIDIA's free servers are often busy: HTTP 503 after ~15 s in their queue, or
    429 when too many requests come in. Then we ask the main model again. After
    m.tries busy answers the backup model (if there is one) is asked too, and we
    keep asking the main model meanwhile: whichever starts first answers.
    """
    main, backup = m.model, m.fallback
    max_tries = m.tries + (EXTRA_TRIES_WITH_BACKUP if backup else 0)
    tries, backup_asked, error = 1, False, None
    running = {_POOL.submit(_start, m, main, messages): main}
    try:
        yield "status", f"Waiting for {label(main)}"
        while running:
            done, _ = wait(running, return_when=FIRST_COMPLETED)
            for future in done:
                name = running.pop(future)
                try:
                    winner = future.result()
                except openai.APIStatusError as exc:
                    if not _busy(exc):
                        raise  # the caller turns this into a friendly message
                    error = exc
                    logger.warning("%s is busy (HTTP %s).", name, exc.status_code)
                    if name != main:
                        continue  # the backup is asked once
                    rate_limited = isinstance(exc, openai.RateLimitError)
                    if backup and not backup_asked and (tries >= m.tries or rate_limited):
                        backup_asked = True
                        running[_POOL.submit(_start, m, backup, messages)] = backup
                        yield "status", f"{label(main)} is busy. Asking {label(backup)} too"
                    if tries < max_tries:
                        tries += 1
                        # 503 already waited ~15 s in the queue; 429 (too many requests) needs a pause.
                        delay = RETRY_DELAY_SECONDS if rate_limited else 0
                        running[_POOL.submit(_start, m, main, messages, delay)] = main
                        if not backup_asked:
                            yield "status", f"{label(main)} is busy. Trying again"
                    continue
                if name != main:
                    logger.warning("%s answered instead of %s.", name, main)
                return winner
        raise error
    finally:
        for future in running:  # tries still waiting: close them when they finish
            _close_later(future)


def stream_chat(history, model=DEFAULT_MODEL):
    """
    Send the conversation to the chosen model and yield the reply piece by piece.

    `history` is a list like [{"role": "user", "content": "Hi"}, ...].
    `model` is a key of MODELS ("reasoning" or "coding").

    Yields (kind, text) pairs:
        ("status",   "...")  what is happening before the model starts, e.g.
                             "Waiting for Nemotron 3 Ultra" (shown in the chat, not saved)
        ("thinking", "...")  reasoning tokens, if the model sends any
        ("answer",   "...")  the normal answer text

    Errors from the openai package are NOT caught here; the caller turns them
    into friendly messages with friendly_error().
    """
    m = MODELS[model]
    messages = [{"role": "system", "content": m.prompt}, *history]
    _, stream, chunks = yield from _open_stream(m, messages)

    try:
        for chunk in chunks:
            # Some providers send extra chunks (e.g. token usage) with no choices.
            if not chunk.choices:
                continue
            delta = chunk.choices[0].delta
            if delta is None:
                continue

            # Reasoning models send their "thinking" in an extra field.
            # The field name depends on the provider:
            #   NVIDIA / vLLM / DeepSeek style -> delta.reasoning_content
            #   OpenRouter                     -> delta.reasoning
            thinking = getattr(delta, "reasoning_content", None) or getattr(delta, "reasoning", None)
            if isinstance(thinking, str) and thinking:
                yield "thinking", thinking

            if delta.content:
                yield "answer", delta.content
    finally:
        # Free the HTTP connection, also when the user stops or clears the chat mid-answer.
        stream.close()


# ---------------------------------------------------------------------------
# Error handling helpers
# ---------------------------------------------------------------------------

def friendly_error(exc, model=DEFAULT_MODEL):
    """Turn an exception into a short message a user can act on."""
    m = MODELS[model]
    # Order matters: APITimeoutError is a kind of APIConnectionError.
    if isinstance(exc, openai.RateLimitError):
        return (
            "Rate limit reached (429): the model is busy or you've sent too many "
            "requests. We tried again already. Please wait a minute and try again."
        )
    if isinstance(exc, openai.APIStatusError) and exc.status_code == 503:
        return (
            f"{m.name} is very busy right now (the free NVIDIA service is full). "
            f"We asked {m.tries + (EXTRA_TRIES_WITH_BACKUP if m.fallback else 0)} times"
            f"{' and tried the backup model' if m.fallback else ''}. Please try again in a minute."
        )
    if isinstance(exc, openai.AuthenticationError):
        return (
            f"The API key was rejected (401). Check {m.env_prefix}_API_KEY in backend/.env, "
            "then restart the backend."
        )
    if isinstance(exc, openai.PermissionDeniedError):
        return "Access denied (403). Your API key may not have access to this model."
    if isinstance(exc, openai.NotFoundError):
        return (
            f"Model or endpoint not found (404). Check {m.env_prefix}_MODEL ({m.model}) "
            f"and {m.env_prefix}_BASE_URL in backend/.env."
        )
    if isinstance(exc, openai.APITimeoutError):
        return "The model took too long to respond. Please try again."
    if isinstance(exc, openai.APIConnectionError):
        return (
            f"Could not connect to the LLM server at {m.base_url}. Check your "
            "internet connection (or, for Ollama, that `ollama serve` is running)."
        )
    if isinstance(exc, openai.APIStatusError):
        return f"The LLM server returned an error (HTTP {exc.status_code}). Please try again."
    return "Something went wrong while talking to the model. See the backend terminal for details."


def log_error(exc):
    """Log an error for the developer, without ever logging the API key."""
    if isinstance(exc, openai.AuthenticationError):
        # Keep this one short: some providers echo part of the key back in 401 messages.
        logger.error("LLM request failed: 401 authentication error")
    elif isinstance(exc, openai.APIStatusError):
        logger.error("LLM request failed: HTTP %s - %s", exc.status_code, exc.message)
    elif isinstance(exc, openai.APIError):
        logger.error("LLM request failed: %s", type(exc).__name__)
    else:
        # A bug in our own code: show the full traceback to make it easy to fix.
        logger.exception("Unexpected error while streaming the reply")
