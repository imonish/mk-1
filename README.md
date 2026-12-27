# MK-1: Reasoning, by Monish

A private AI chat website for friends and family. It looks and feels like ChatGPT, runs on NVIDIA's free AI models, and is online 24/7 for €0 a month.

**Live site:** https://monish.alwaysdata.net

![The MK-1 home page](docs/images/landing-light.png)

> **Watch the walkthrough:** [docs/video/MK-1-walkthrough.mp4](docs/video/MK-1-walkthrough.mp4) is a narrated, 7-minute tour of everything below. Subtitles are in [MK-1-walkthrough.srt](docs/video/MK-1-walkthrough.srt).

---

## At a glance

| | |
|---|---|
| **What it is** | A chat website where friends ask questions, write code, translate and make pictures |
| **Website** | React, TypeScript, Vite, Tailwind CSS, with a Three.js animated sky |
| **Server** | Python and FastAPI, with an SQLite database |
| **AI models** | NVIDIA Nemotron for chat and coding, Riva for translation, FLUX for pictures |
| **Hosting** | alwaysdata free plan, updated with one double-click |
| **Who can use it** | Anyone who makes an account, 50 messages each per day |

---

## How it works

The browser never talks to NVIDIA directly. Every message goes through the MK-1 server, which keeps the API keys secret.

```mermaid
flowchart LR
    A["Your browser<br/>MK-1 website (React)"] -- "message" --> B["MK-1 server<br/>FastAPI"]
    B -- "answer, word by word" --> A
    B <--> D[("SQLite database<br/>accounts, chats, pictures")]
    B -- "API key stays here" --> C["NVIDIA models<br/>Nemotron · Riva · FLUX · Cosmos"]
    C -- "streamed answer" --> B
```

What happens when someone presses Send:

```mermaid
sequenceDiagram
    participant U as Browser
    participant S as MK-1 server
    participant N as NVIDIA
    U->>S: message + chosen model
    S->>S: check login and daily limit (50)
    S->>N: chat history + system prompt
    N-->>S: thinking, then answer pieces
    S-->>U: streams each piece as it arrives
    S->>S: saves the answer in the database
```

---

## Features

### Answers that stream in, with visible thinking

Answers appear word by word. The **Thought for N seconds** section shows how the model reasoned. Answers are short by design, usually under 120 words.

![A chat answer with the Thinking section open](docs/images/chat-thinking.png)

### Five models in one button

| Choice | What it does |
|---|---|
| **Nemotron** | Everyday questions, ideas and planning |
| **Coding** | Writes, fixes, explains and tests code |
| **Translation** | English and 36 languages, including Hindi |
| **AI Image** | Makes a picture from words, or changes one you upload |
| **AI Video** | Short videos. Waiting for NVIDIA to enable it; it turns on by itself |

![The model picker](docs/images/model-picker.png)

### Coding, diagrams and code blocks

Coding mode gives working code first, then a short explanation. Ask for a diagram and you get a real flowchart drawn inside the answer.

| Coding | Diagrams |
|---|---|
| ![Coding answer](docs/images/chat-coding.png) | ![Diagram answer](docs/images/chat-diagram.png) |

### Translation

- Pick the language with the **to Hindi ▾** button, or type something like "To French: good morning".
- It sends one line at a time, because the model drops lines from long input.
- Between two non-English languages it goes through English, so the meaning doesn't drift.
- It can also translate the text inside a picture.

### AI Image and picture uploads

- Upload a picture with the button, by pasting, or by dragging it in. It's shrunk in the browser first.
- Nemotron "sees" the picture through a vision model that describes it.
- AI Image draws with FLUX.2 klein. To change a photo, a vision model describes it with the change, then FLUX draws it again.

### Day and night themes, and phones

| Night theme | On a phone |
|---|---|
| ![Dark theme](docs/images/chat-dark.png) | <img src="docs/images/phone.png" alt="MK-1 on a phone" width="260"> |

### Admin area for the owner

The owner can add people, reset passwords, turn accounts off, delete them, and see every sign-in attempt. *The names below are sample data.*

| People | Sign-in history |
|---|---|
| ![People page](docs/images/admin-people.png) | ![Admin overview](docs/images/admin-logins.png) |

---

## The models

| Role | Model | Notes |
|---|---|---|
| Chat and Coding | `nvidia/nemotron-3.5-super-vl-120b-a12b` | 120B parameters, sees pictures. **Changed on 2026-12-27**, see below |
| Coding backup | `minimaxai/minimax-m3.1-flash` | Asked at the same time when NVIDIA is busy. First to answer wins |
| Translation | `nvidia/riva-translate-4b-instruct-v2` | Has its own key |
| AI Image | FLUX.2 klein 4B | Free queue takes 5 s to 3 min |
| AI Video | Cosmos 3 Nano | Not enabled for this key yet |

**Why the change:** MK-1 was designed around **Nemotron 3 Ultra** (550B parameters, about 55B active at a time). On 2026-12-27, NVIDIA started answering "404, not found for this account" for Ultra, even though it still appears in the model list. Chat and Coding now use Nemotron 3.5 Super, which this key can reach. The old setting is kept as a comment in `backend/.env`.

### Built to survive busy free models

```mermaid
flowchart LR
    Q[Question] --> M{Main model busy?}
    M -- no --> A[Answer streams back]
    M -- "yes (503 / 429)" --> R[Retry main model]
    R --> B[Also ask backup model]
    B --> W[Whichever starts first answers]
    W --> A
```

- Pictures: a fresh request every 20 s, up to 4 within 3 minutes.
- Answers are saved while they stream, so a server restart doesn't lose them.
- A failed answer doesn't count against the daily limit.

---

## How we built it

| Part | Tools |
|---|---|
| Website | React 19, TypeScript, Vite, Tailwind CSS, Three.js, Mermaid, react-markdown |
| Server | Python, FastAPI, SQLite, the OpenAI-compatible client pointed at NVIDIA |
| Hosting | alwaysdata free plan, SSH upload with a saved key |

**Decisions along the way (all on 2026-12-09):**

1. **Free hosting.** alwaysdata was picked because the PC can't stay on all day. Render and Hugging Face wipe the database, and Koyeb and Oracle need a card.
2. **Short answers.** The average answer went from 194 to 39 words, and from 18 s to 8 s.
3. **Faster coding.** The first coding model took 44 to 92 s per answer, so it was removed. Coding now answers in about 5 s.
4. **New powers.** Picture uploads, AI Image, AI Video and Translation were added.
5. **Polish.** Menus no longer get cut off on phones, and settings changes apply after a deploy.

---

## How it's deployed

```mermaid
flowchart LR
    A["Double-click<br/>deploy-mk1.bat"] --> B["Build the website<br/>npm run build"]
    B --> C["Upload over SSH<br/>code + settings"]
    C --> D["Server restarts<br/>into the new version"]
    D --> E["Script waits until<br/>the site answers"]
```

- The online database and uploaded pictures are **never** replaced by a deploy.
- Full first-time setup: [deploy/README.md](deploy/README.md).
- Server logs: run `deploy-mk1.bat logs`.

> **Note:** the live site still uses the old Nemotron 3 Ultra setting until the next deploy. Run `deploy-mk1.bat` to send the model change online.

---

## Security

**Already done right:** salted PBKDF2 password hashes (240,000 rounds), HttpOnly and SameSite login cookies, owner checks on every chat and picture, upload size and type checks, API keys only on the server, safety headers, and no raw HTML in answers.

**Found in the review, most important first:**

| Risk | Issue |
|---|---|
| 🔴 High | The owner's phone number and email are in the public JavaScript, readable without logging in |
| 🔴 High | Sign-up is open with no limits, so strangers can make many accounts and spend the NVIDIA credits |
| 🟠 Medium | Anyone who knows the admin's username can lock the owner out with 10 wrong passwords |
| 🟠 Medium | Usernames can be discovered through sign-up and login timing |
| ⚪ Low | 6-character passwords allowed, no Content-Security-Policy, history tables never cleaned up |

Details, proof and fixes: **[docs/security.md](docs/security.md)**.

---

## Project structure

```
nemotron-chat/
├── README.md          start here
├── deploy-mk1.bat     one-click update of the live site
├── backend/           FastAPI server, models, database
│   ├── serve.py       runs the website and API together (used online)
│   ├── mk1.py         API: logins, chats, messages, uploads, admin
│   ├── llm.py         chat models, prompts, retries, backup model
│   ├── media.py       AI Image, AI Video, uploads, vision model
│   ├── translate.py   translation
│   ├── manage.py      admin commands for the terminal
│   └── main.py        local development server
├── web/               the React website (was MK-1/MK-1)
│   └── src/           pages, components, api, three (the sky)
├── deploy/            upload script and its guide
├── docs/
│   ├── context.md     project notes to paste into a new Claude chat
│   ├── security.md    security review
│   ├── images/        screenshots
│   └── video/         walkthrough video, subtitles, narration script
└── legacy/
    └── nemotron-chat-v1/   the very first version, not used online
```

---

## Run it on your computer

You need Python 3.10+ and Node.js 22+. Both folders already have their libraries installed on this PC.

**Option A: like the live site, one address**

```powershell
cd web
npm run build
cd ..\backend
.\venv\Scripts\python.exe serve.py
```

Then open http://127.0.0.1:8080.

**Option B: while changing the code, two terminals**

```powershell
# terminal 1
cd backend
.\venv\Scripts\python.exe -m uvicorn main:app --reload --port 8000

# terminal 2
cd web
npm run dev
```

Then open http://localhost:5173.

All settings live in `backend/.env`, and `backend/.env.example` lists every one. Never share `.env`: it holds the API keys and the admin password.
