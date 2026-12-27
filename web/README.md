# MK-1 — Reasoning, by Monish

A private AI chat for close friends. This folder is the **website** (frontend) only.
It runs on its own with a pretend backend, so you can try everything before your FastAPI backend is connected.

## Run it on a new computer

1. Install **Node.js 22 or newer** from https://nodejs.org (the LTS version is fine).
2. Unzip this folder and open a terminal inside it (the folder that has `package.json`).
3. Install the libraries (needs internet, takes a minute or two):

   ```
   npm install
   ```

4. Start it:

   ```
   npm run dev
   ```

5. Open **http://localhost:5173** in your browser.

It talks to the FastAPI backend in the `backend` folder, so start that first (see the main README).
To try the site without a backend, set `USE_MOCK = true` in `src/config.ts`.

## Accounts

- **Anyone can make an account** on the **Join** page (`/signup`) with a username and password. No invite code is needed.
- **Your admin login** is `ADMIN_USERNAME` and `ADMIN_PASSWORD` in `backend/.env`. Change the password there any time, then restart the backend.
- **Managing people:** **Admin → People** (`/admin/people`, only you can open it) lists every account with when and how it was made and its last sign-in. There you can add a person, give someone a new password, turn an account off, or delete it with all its chats. Passwords are stored scrambled, so they can't be shown, only replaced: when you set one, the page shows it once to copy and send.
- **From the terminal** (inside `backend`): `.\venv\Scripts\python.exe manage.py` shows the commands: `users`, `adduser NAME`, and `password NAME` for someone who forgot theirs.
- After 10 wrong passwords within 15 minutes, that username has to wait 15 minutes before trying again.

## Connect your FastAPI backend

1. Copy `.env.example` to a new file named `.env` and put your backend's address in it:

   ```
   VITE_API_URL=http://localhost:8000
   ```

   If the backend is on another computer, use that computer's address, for example `http://192.168.1.20:8000`.

2. In `src/config.ts`, change `USE_MOCK = true` to `USE_MOCK = false`.
3. Stop the site (Ctrl + C) and run `npm run dev` again.

The backend must allow the website to call it with cookies. In FastAPI:

```python
from fastapi.middleware.cors import CORSMiddleware

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],  # the website's address
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
```

### What the website asks the backend for

Login is a cookie the backend sets. All data is JSON; the shapes are in `src/api/types.ts`.
Every path starts with `/api` (for example `/api/auth/login`); `backend/mk1.py` serves them all.

| Method | Path | Body | Returns |
|---|---|---|---|
| POST | `/auth/login` | `{username, password}` | User |
| POST | `/auth/signup` | `{username, password}` | User |
| POST | `/auth/logout` | | nothing |
| GET | `/auth/me` | | User (or 401 when logged out) |
| GET | `/chats` | | list of chats `{id, title, updatedAt}` |
| POST | `/chats` | | new chat |
| GET | `/chats/{id}` | | chat with `messages` |
| PATCH | `/chats/{id}` | `{title}` | nothing |
| DELETE | `/chats/{id}` | | nothing |
| POST | `/chats/{id}/messages` | `{content}` | a stream (below) |
| GET | `/usage` | | `{used, limit, resetsAt}` |
| GET | `/admin/users` | | list of Users, with `createdAt`, `joinedVia`, `lastSeen` |
| POST | `/admin/users` | `{username, password?}` | `{user, password}` (empty password: one is made) |
| POST | `/admin/users/{id}/password` | `{password?}` | `{password}` (and logs them out) |
| PATCH | `/admin/users/{id}` | `{active}` | nothing |
| DELETE | `/admin/users/{id}` | | nothing (their chats go too) |
| GET | `/admin/logins` | | sign-in history, newest first: `{id, username, at, device, ok}` |

The backend should record **every** sign-in attempt (right or wrong password) for `/admin/logins`.
Times (`at`, `updatedAt`, `createdAt`) are milliseconds since 1970.

**Streaming an answer** (`POST /chats/{id}/messages`) uses Server-Sent Events. Send these events, each with `data: {"text": "..."}`:

```
event: thinking      ← a piece of the reasoning (optional)
event: token         ← a piece of the answer
event: error         ← something went wrong; text is shown to the user
```

Close the stream when the answer is finished.

## Other commands

- `npm run build` — makes the finished site in the `dist` folder, ready to put on a server.
- `npm run preview` — opens that finished build to check it.

## Where things are

- `src/pages` — the pages: home, login / join, chat, admin, about
- `src/components` — the parts: message input, messages, sidebar, settings
- `src/three` — the live sky background and the opening animation
- `src/api` — `mock.ts` (pretend backend), `real.ts` (your FastAPI backend)
- `src/config.ts` — mock on/off, backend address, owner details, daily limit
- `src/styles/index.css` — colours for the light and dark themes
