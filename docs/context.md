# MK-1: project context

Paste or attach this file at the start of a new chat so Claude knows the project.
Last updated: 2026-12-27. The site was built and shipped on 2026-12-09. Changes since then are under "2026-12-27" below.

## What MK-1 is

MK-1 is Monish's own AI chat website, a ChatGPT-style site that runs on NVIDIA's free AI models.

- **Live site:** https://monish.alwaysdata.net (alwaysdata free plan, account `monish`)
- **Project folder:** `C:\Users\imoni\OneDrive\Documents\nivi\nemotron-chat`
- **Backend:** Python FastAPI in `backend/`
- **Website:** React + Vite + TypeScript + Tailwind in `web/`
- `legacy/nemotron-chat-v1/` is the older first version of the site; it is not used online.

## What we built

### The website
- A landing page with a chat box, sign-up and log-in, About and Admin pages, and a People page.
- A chat page with:
  - a sidebar of chats you can rename and delete;
  - answers that stream in word by word, with a "Thinking…" section and a Stop button;
  - Markdown, code blocks and Mermaid diagrams in answers;
  - light and dark themes (a cloudy daylight sky and a moonlit night sky; `src/three/` draws the sky);
  - a layout that works on phones.
- A daily limit of 50 messages per user, with a counter under the chat box.
- An admin area for the owner (`monish`): add, edit and delete users, reset passwords, and see the sign-in history.

### The model picker (the button in the chat box)

| Choice | Model | Notes |
|---|---|---|
| **Nemotron 3 Ultra** | `nvidia/nemotron-3-ultra-550b-a55b` | The default. Answers are kept short (under ~120 words, up to 5 bullets) because Monish wanted that for everyone. |
| **Coding** | Nemotron 3 Ultra with a coding prompt | Code first, then at most ~100 words. MiniMax M3.1 Flash is the backup when NVIDIA is busy. Answers in ~5 s. |
| **Translation** | `nvidia/riva-translate-4b-instruct-v2` | Has its own NVIDIA key. More below. |
| **AI Image** | FLUX.2 klein 4B | Makes pictures. It can also "change" an uploaded picture: a vision model describes the picture with the change, then FLUX draws a new one. |
| **AI Video** | Cosmos 3 Nano | NVIDIA doesn't give this key access yet (404). The picker shows "Not available right now", and it turns on by itself once NVIDIA enables it (the site checks every 10 minutes). |

### Uploads
- A picture button in the chat box; paste and drag-and-drop also work.
- Pictures are shrunk in the browser (longest side up to 1536 px) before uploading.
- Nemotron reads the picture through the vision model `nvidia/nemotron-3.5-super-vl-120b-a12b`.

### Translation
- Pick the language with the "to French ▾" button, or type something like "To Hindi: good morning".
- It covers English plus 36 languages. **Hindi is its only Indian language.** For Tamil, Telugu and the others, MK-1 tells people to ask Nemotron.
- It can translate the text in an uploaded picture.
- How the model behaves (found by testing):
  - The model needs a language-pair tag (like `en-fr`) as its system message.
  - Between two non-English languages, MK-1 goes through English, because direct translation drifts in meaning.
  - MK-1 sends text one line at a time, because the model drops lines from longer input. Lists and line breaks are kept.
  - Requests go one at a time, because parallel requests get 429.
  - Each line takes under a second.

### Things that make it reliable on free NVIDIA models
- When a model is busy (503 or 429), MK-1 asks again, then asks the backup model too. Whichever answers first wins.
- AI Image re-asks after 20 s (up to 4 requests within 3 minutes), because FLUX's free queue takes anywhere from 5 s to 3 minutes.
- Answers that are still streaming are saved, even if the server restarts.

## 2026-12-27: model switch, tidy-up, README and video

- **Nemotron 3 Ultra stopped working for this key.** NVIDIA still lists it, but every request returns 404 "not found for account". In `backend/.env`, `LLM_MODEL` and `CODING_MODEL` now use `nvidia/nemotron-3.5-super-vl-120b-a12b`, and `LLM_NAME=Nemotron 3.5 Super`. The Ultra lines are kept as comments. **The live site still has the old setting until the next deploy.**
- **NVIDIA-side problems seen the same day:** Riva Translate timed out on every request, and FLUX returned `CONTENT_FILTERED` for every prompt, even "a red apple". Nothing in MK-1's code caused these. Check again before changing anything.
- **Folders were reorganized:** `MK-1/MK-1/` became `web/`, `frontend/` became `legacy/nemotron-chat-v1/`, and this file moved to `docs/`. `backend/serve.py` and `deploy/deploy.py` were updated to match, and a fresh build was checked.
- **New docs:** `README.md` (illustrated overview), `docs/security.md` (security review), `docs/images/` (screenshots), and `docs/video/` (narrated walkthrough, subtitles, narration script).
- `web/src/config.ts` still says `MODEL_NAME = 'NVIDIA Nemotron 3 Ultra'` for the About page. Update it if the switch to Super stays.

## History of decisions (all on 2026-12-09)
1. The site went live on alwaysdata's free plan. Monish wanted it completely free, and his PC can't stay on all day. Render and Hugging Face wipe the database, and Koyeb and Oracle need a card.
2. Answers were made short for everyone (194 → 39 words on average, 18 s → 8 s).
3. Coding was first Kimi K3.1 Pro. It was too slow on NVIDIA's free queue (44–92 s per answer), so **Monish asked to remove Kimi**. Coding now runs on Nemotron (~5 s).
4. Uploads, AI Image and AI Video were added.
5. Translation was added with a new NVIDIA key.
6. Final fixes:
   - The model and language menus no longer get cut off on short screens or phones (`src/hooks/useMenuRoom.ts`).
   - A server restart after a deploy used to keep old settings, so changed `.env` values didn't apply. Fixed in `backend/serve.py`.
7. Everything was tested in a real browser against the live site, and the test accounts were deleted afterwards.

## Key files

**Backend (`backend/`)**

| File | What it does |
|---|---|
| `serve.py` | Runs the site and the API together on the server, and restarts itself after a deploy |
| `mk1.py` | API routes: login and signup, chats, messages, models, uploads, usage, admin. The database is SQLite (`mk1.db`). |
| `llm.py` | The chat models (Nemotron, Coding), prompts, retries and the backup model |
| `media.py` | AI Image, AI Video, uploads, the vision model |
| `translate.py` | Translation |
| `manage.py` | Command-line admin tools |
| `main.py` | Old local-only dev server |
| `.env` | **Secret:** API keys and the admin password. Never share it or paste it into a chat. `.env.example` shows every setting. |

**Website (`web/src/`)**

| Path | What it is |
|---|---|
| `pages/` | Landing, Chat, Auth, About, Admin, People |
| `components/` | Composer (chat box), ModelPicker, LanguagePicker, MessageView, Sidebar, SettingsModal, … |
| `api/` | `real.ts` talks to the backend; `mock.ts` is a fake backend for working on the website without the server |
| `config.ts` | Model display names |

## How to run and deploy
- **Deploy:** double-click `deploy-mk1.bat` in the project folder (or run `backend\venv\Scripts\python.exe deploy\deploy.py`). It:
  1. builds the website;
  2. uploads everything except the database over SSH (key `~/.ssh/mk1_alwaysdata`);
  3. waits until the new version is online.
- **Server logs:** `deploy.py logs`. The startup line lists every model the server loaded.
- **Run locally:** build the website (`npm run build` in `web`), then run `backend\venv\Scripts\python.exe serve.py` and open http://127.0.0.1:8080.
- **Server layout:** everything is in `~/mk1` (code, `site/`, `venv/`, `.env`, `mk1.db`, `media/`). The database and uploaded pictures are never replaced by a deploy.

## Open questions for Monish
- Fix the security findings in `docs/security.md`? The top one: the phone number and email in `web/src/config.ts` are readable in the public JavaScript.
- Should your email and phone number stay on the About page and in the landing page footer?
- Should sign-up stay open? Anyone can make an account and use the NVIDIA keys (50 messages a day each).
- AI Video waits on NVIDIA. Nothing to do until they enable Cosmos for the key.

## Notes for Claude
- Keep answers and new prompts short by default. When Monish says "briefly", he usually means the current answer is *too long*.
- Don't bring Kimi back unless Monish asks.
- Before switching picture models, test which ones the key can actually use. Most return 404 for this account.
- Never print API keys or the admin password.
