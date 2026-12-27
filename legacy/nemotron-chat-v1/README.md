# Nemotron Chat

A small chat app for testing **NVIDIA Nemotron 3 Ultra**, or any model with an OpenAI-compatible API.

- The **backend** (Python + FastAPI) holds your API key, talks to the model, and streams the answer back.
- The **frontend** (React + Vite) shows the answer as it arrives. It includes a collapsible "Thinking…" box, Markdown, code blocks and Mermaid diagrams.

```
Browser (React, port 5173)  ──►  FastAPI (port 8000)  ──►  NVIDIA / OpenRouter / Ollama
                                 your API key stays here
```

## What you need

- **Python 3.10+**: check with `python --version`
- **Node.js 22.12+**: check with `node --version`

---

## 1. Get a free API key

Pick **one** option.

### Option A: NVIDIA (build.nvidia.com), the default

1. Go to <https://build.nvidia.com> and sign in or create a free NVIDIA account.
2. Search for **Nemotron 3 Ultra** and open the model page.
3. Click **Get API Key**, generate a key and copy it. It starts with `nvapi-`.
4. While you're on that page, check the exact model ID shown in the code sample, e.g. `nvidia/nemotron-3-ultra-550b-a55b`.

Free keys come with limited credits and rate limits, which is fine for testing.

### Option B: OpenRouter (openrouter.ai)

1. Sign up at <https://openrouter.ai>.
2. Go to <https://openrouter.ai/keys>, click **Create Key** and copy it. It starts with `sk-or-`.
3. Use the model ID ending in `:free` (already filled in `.env.example`). Free models have per-minute and per-day request limits.

### Option C: Ollama (runs on your own computer, no key needed)

1. Install Ollama from <https://ollama.com>.
2. Download a model: `ollama pull qwen2.5:7b`

---

## 2. Create `backend/.env` from `.env.example`

**Windows (PowerShell):**

```powershell
cd backend
copy .env.example .env
```

**macOS / Linux:**

```bash
cd backend
cp .env.example .env
```

Open `backend/.env` in your editor:

- **NVIDIA:** replace `nvapi-your-key-here` with your key.
- **OpenRouter or Ollama:** put a `#` in front of the three NVIDIA lines. Then remove the `#` from the three lines of the option you want, and paste your key (Ollama accepts any text as the key).

Keep only **one** set of `LLM_...` lines active. `.env` is listed in `.gitignore`, so your key won't be committed to git.

---

## 3. Run the backend (terminal 1)

**Windows (PowerShell):**

```powershell
cd backend
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

> If PowerShell says running scripts is disabled, run this once:
> `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, then try `Activate.ps1` again.

**macOS / Linux:**

```bash
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

To check that it works, open <http://localhost:8000/api/health>. You should see something like:

```json
{ "status": "ok", "model": "nvidia/nemotron-3-ultra-550b-a55b" }
```

## 4. Run the frontend (terminal 2)

```bash
cd frontend
npm install
npm run dev
```

Open <http://localhost:5173>. The model name should appear in the top bar.

Next time you only need `uvicorn main:app --reload --port 8000` (after activating the venv) and `npm run dev`.

---

## 5. Three prompts to try

1. **Markdown + code:**
   `Explain the difference between a process and a thread, with a short Python example.`
   Expect headings or bullets and a styled Python code block. If the model reasons, a grey **Thinking…** box appears above the answer. Click it to expand.

2. **Project structure diagram:**
   `Show me the folder structure of a typical FastAPI + React project as a diagram.`
   Expect a Mermaid diagram. While the answer is streaming you'll see the raw diagram code. It turns into a drawing once the answer is complete.

3. **Flowchart:**
   `Draw a flowchart of a user login process, including the "forgot password" path.`
   Expect a flowchart with decision branches. If the model writes invalid Mermaid, the app shows the raw code instead of breaking.

These three prompts are also clickable on the app's start screen.

---

## How it works

| File | What it does |
| --- | --- |
| `backend/llm.py` | Reads `.env`, creates the one OpenAI client, streams the reply, splits "thinking" from "answer", retries once on 429, and turns errors into friendly messages. |
| `backend/main.py` | FastAPI app: `GET /api/health`, `POST /api/chat` (streams Server-Sent Events), CORS for `localhost:5173`. |
| `frontend/src/api.js` | Calls the backend and reads the event stream. **No API key here.** |
| `frontend/src/App.jsx` | Chat state, top bar, sending the full history with every request, Stop and Clear chat. |
| `frontend/src/components/Message.jsx` | One chat bubble: Thinking box, loading dots, answer, red error text. |
| `frontend/src/components/Markdown.jsx` | Renders Markdown with `react-markdown` and picks out `mermaid` code blocks. |
| `frontend/src/components/MermaidDiagram.jsx` | Draws a diagram with the `mermaid` package, or falls back to showing the code. |
| `frontend/src/components/ChatInput.jsx` | Text box: Enter sends, Shift+Enter adds a new line. |
| `frontend/src/styles.css` | Dark theme. The colors are variables at the top of the file. |

Each event the backend streams is one line of JSON:

```
data: {"type": "thinking", "content": "Let me think..."}
data: {"type": "answer",   "content": "Here is"}
data: {"type": "error",    "content": "Rate limit reached..."}
data: {"type": "done",     "content": ""}
```

---

## Put MK-1 online

To run MK-1 for friends 24/7 on a free server, with your PC off, follow [deploy/README.md](deploy/README.md). After the first setup, every update is a double-click on `deploy-mk1.bat`.

---

## Troubleshooting

| You see | What to do |
| --- | --- |
| **"Backend offline"** in the top bar | Start the backend (step 3) and refresh the page. |
| **"LLM_API_KEY is not set"** | Create `backend/.env` (step 2), save it, and **restart** the backend. `--reload` only watches `.py` files, so changes to `.env` need a restart. |
| **401: API key rejected** | The key is wrong or was revoked. Copy it again into `backend/.env` and restart the backend. |
| **404: model not found** | `LLM_MODEL` doesn't match an available model. Copy the exact model ID from the provider's model page. |
| **429: rate limit** | The app already retried once after 3 seconds. Wait a minute, or try another provider. |
| **Could not connect to the LLM server** | Check your internet connection. For Ollama, make sure the Ollama app (or `ollama serve`) is running. |
| No **Thinking…** box | That model or provider doesn't send reasoning tokens separately. The answer still works. |
| `Port 5173 is already in use` | Close the other app using that port. The frontend must run on 5173 because that's the address the backend allows (CORS). |
| Backend on a different port | Create `frontend/.env.local` containing `VITE_API_URL=http://localhost:YOUR_PORT`, then restart `npm run dev`. |
