// Fake backend that lives in the browser (localStorage). Great for testing the UI.
// Try: log in as "monish" (admin) or any username, with any password of 4+ characters.
import { DAILY_LIMIT } from '../config';
import type { AdminUser, Api, ChatFull, ChatSummary, LoginEvent, Media, Message, ModelInfo, User } from './types';

const MODELS: ModelInfo[] = [
  { id: 'reasoning', name: 'Nemotron 3 Ultra', description: 'Thinks it through. For questions, ideas and everyday tasks', ready: true, kind: 'chat' },
  { id: 'coding', name: 'Coding', description: 'Writes, fixes, explains and tests code', ready: true, kind: 'chat' },
  { id: 'translation', name: 'Translation', description: 'Translates between English and 36 languages, including Hindi', ready: true, kind: 'translate',
    languages: [{ code: 'en', name: 'English' }, { code: 'hi', name: 'Hindi' }, { code: 'fr', name: 'French' }, { code: 'ja', name: 'Japanese' }] },
  { id: 'image', name: 'AI Image', description: 'Creates pictures from your words, or from a picture you add', ready: true, kind: 'image' },
  { id: 'video', name: 'AI Video', description: 'Makes short videos from your words or a picture', ready: false, kind: 'video' },
];

// Pictures added in this tab (they live only until the page reloads)
const uploads = new Map<string, Media>();

// A stand-in for AI Image: a coloured square with the prompt on it
function fakePicture(prompt: string): Media {
  const hue = [...prompt].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  const words = prompt.replace(/[<>&"]/g, '').slice(0, 60);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="hsl(${hue} 70% 62%)"/><stop offset="1" stop-color="hsl(${(hue + 60) % 360} 60% 38%)"/>
    </linearGradient></defs>
    <rect width="1024" height="1024" fill="url(#g)"/>
    <text x="512" y="520" font-family="sans-serif" font-size="40" fill="white" text-anchor="middle">${words}</text>
  </svg>`;
  return { id: uid(), url: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg), kind: 'image', mime: 'image/svg+xml', width: 1024, height: 1024 };
}

const KEY = 'mk1.mock.v1';

interface DB {
  me: string | null;
  users: User[];
  chats: ChatFull[];
  logins: LoginEvent[];
}

// "Chrome on Windows", "Safari on iPhone"… good enough for a login history.
function deviceName(): string {
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const os = /iPhone|iPad/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'unknown device';
  return `${browser} on ${os}`;
}

function seedLogins(): LoginEvent[] {
  const now = Date.now();
  const h = 3_600_000;
  return [
    { id: uid(), username: 'arun', at: now - 2 * h, device: 'Chrome on Android', ok: true },
    { id: uid(), username: 'divya', at: now - 5 * h, device: 'Safari on iPhone', ok: true },
    { id: uid(), username: 'karthik', at: now - 7 * h, device: 'Chrome on Windows', ok: false },
    { id: uid(), username: 'karthik', at: now - 7 * h + 60_000, device: 'Chrome on Windows', ok: true },
    { id: uid(), username: 'arun', at: now - 26 * h, device: 'Chrome on Android', ok: true },
  ];
}

function recordLogin(db: DB, username: string, ok: boolean) {
  db.logins.unshift({ id: uid(), username: username.trim().toLowerCase(), at: Date.now(), device: deviceName(), ok });
  db.logins = db.logins.slice(0, 200); // keep the newest 200
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const uid = () => Math.random().toString(36).slice(2, 10);

// What the People page shows about an account (the mock doesn't track when or how people joined).
function asAdminUser(db: DB, u: User): AdminUser {
  const last = db.logins.find((l) => l.ok && l.username === u.username.toLowerCase());
  return { ...u, createdAt: null, joinedVia: u.role === 'admin' ? 'owner' : 'signup', inviteCode: null, lastSeen: last?.at ?? null };
}
const mockPassword = () => ['Mango', 'River', 'Tiger', 'Lotus'][Math.floor(Math.random() * 4)] + '-Demo-' + (10 + Math.floor(Math.random() * 90));

function seed(): DB {
  const now = Date.now();
  const day = 86_400_000;
  const mkUser = (username: string, used: number, role: User['role'] = 'user'): User => ({
    id: uid(), username, role, active: true, usedToday: used, dailyLimit: DAILY_LIMIT,
  });
  return {
    me: null,
    users: [mkUser('monish', 8, 'admin'), mkUser('arun', 21), mkUser('divya', 3), mkUser('karthik', 0)],
    logins: seedLogins(),
    chats: [
      { id: uid(), title: 'Explain a concept simply', updatedAt: now - 3_600_000, messages: [] },
      { id: uid(), title: 'Weekend trip planning', updatedAt: now - day - 3_600_000, messages: [] },
      { id: uid(), title: 'Python recursion help', updatedAt: now - 5 * day, messages: [] },
    ],
  };
}

function load(): DB {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const db = JSON.parse(raw) as DB;
      db.logins ??= seedLogins(); // data saved before the login history existed
      return db;
    }
  } catch { /* ignore broken data */ }
  const db = seed();
  save(db);
  return db;
}
function save(db: DB) {
  localStorage.setItem(KEY, JSON.stringify(db));
}
const summary = (c: ChatFull): ChatSummary => ({ id: c.id, title: c.title, updatedAt: c.updatedAt });

function requireMe(db: DB): User {
  const u = db.users.find((x) => x.id === db.me);
  if (!u) throw new Error('Please log in again.');
  return u;
}

// ── Canned answers so you can test markdown, tables, code and diagrams ──
const ANSWERS: { thinking: string; text: string }[] = [
  {
    thinking: 'The user wants a clear explanation. I should start simple, give one analogy, then add a small example and a quick summary table.',
    text: `Here's the idea in plain words.

## Think of it like a recipe

A **function** is a recipe: you give it ingredients (inputs) and it hands back a dish (output). You can reuse the recipe as many times as you like.

| Concept | Kitchen analogy | Example |
| --- | --- | --- |
| Function | A recipe | \`greet(name)\` |
| Argument | An ingredient | \`"Monish"\` |
| Return value | The finished dish | \`"Hello, Monish!"\` |

Here is a tiny example in Python:

\`\`\`python
def greet(name: str) -> str:
    """Return a friendly greeting."""
    return f"Hello, {name}!"

print(greet("Monish"))  # Hello, Monish!
\`\`\`

> Tip: keep each function focused on **one** job. It makes your code easier to test.

Want me to go deeper on any part?`,
  },
  {
    thinking: 'A project structure diagram is best as a mermaid flowchart. Keep it small and readable, then explain each box briefly.',
    text: `Here's a clean structure for a small web app, drawn as a diagram:

\`\`\`mermaid
graph TD
  A[Browser] --> B[React Frontend]
  B --> C{USE_MOCK?}
  C -->|true| D[Mock API]
  C -->|false| E[FastAPI Backend]
  E --> F[(Database)]
  E --> G[NVIDIA Model API]
\`\`\`

### What each part does

1. **React Frontend** – the screens you see.
2. **Mock API** – fake data so you can build the UI first.
3. **FastAPI Backend** – real logins, limits and chat storage.
4. **NVIDIA Model API** – produces the AI answers.

\`\`\`ts
// One flag switches between fake and real data
export const USE_MOCK = true;
\`\`\``,
  },
  {
    thinking: 'This is a planning request. A short structured weekly plan works best, with a table for clarity and a few tips.',
    text: `Let's plan a calm, productive week.

| Day | Focus | Time block |
| --- | --- | --- |
| Mon | Deep work on your main project | 9:00 – 12:00 |
| Tue | Learning & reading | 10:00 – 11:30 |
| Wed | Meetings & catch-ups | Afternoon |
| Thu | Deep work, round two | 9:00 – 12:00 |
| Fri | Review, tidy up, plan next week | 3:00 – 4:30 |

**Three simple rules**

- Pick **one** big goal per day.
- Protect your first two hours of the morning.
- Leave Friday afternoon light.

Tell me your real commitments and I'll tailor this for you.`,
  },
  {
    thinking: 'Logic puzzle: set it up, reason step by step, give the answer clearly without rambling.',
    text: `Let's solve it step by step.

**Puzzle:** Asha, Bala and Chitra each own a different pet: a cat, a dog or a fish.

1. Asha does **not** own the dog.
2. Chitra does **not** own the cat.
3. Bala owns the **fish**.

Bala has the fish, so Asha and Chitra share the cat and the dog. Asha can't have the dog, so Asha has the **cat** and Chitra has the **dog**.

| Friend | Pet |
| --- | --- |
| Asha | Cat |
| Bala | Fish |
| Chitra | Dog |`,
  },
];
let answerIndex = 0;

function chunkWords(text: string): string[] {
  // Keep whitespace attached so the text reassembles exactly.
  return text.match(/\S+\s*|\s+/g) ?? [text];
}

export const mockApi: Api = {
  async login(username, password) {
    await sleep(700);
    const db = load();
    const user = db.users.find((u) => u.username.toLowerCase() === username.trim().toLowerCase());
    const wrong = !user || password.length < 4;
    if (wrong || !user.active) {
      recordLogin(db, username, false); // failed attempts are kept too
      save(db);
      throw new Error(wrong ? 'Wrong username or password.' : 'This account is turned off. Ask Monish to turn it back on.');
    }
    recordLogin(db, user.username, true);
    db.me = user.id;
    save(db);
    return user;
  },
  async signup(username, password) {
    await sleep(800);
    const db = load();
    if (db.users.some((u) => u.username.toLowerCase() === username.trim().toLowerCase())) throw new Error('That username is taken.');
    if (password.length < 6) throw new Error('Password must be at least 6 characters.');
    const user: User = { id: uid(), username: username.trim(), role: 'user', active: true, usedToday: 0, dailyLimit: DAILY_LIMIT };
    db.users.push(user);
    recordLogin(db, user.username, true);
    db.me = user.id;
    save(db);
    return user;
  },
  async logout() {
    const db = load();
    db.me = null;
    save(db);
  },
  async getMe() {
    await sleep(150);
    const db = load();
    return db.users.find((u) => u.id === db.me) ?? null;
  },
  async listChats() {
    await sleep(150);
    return load().chats.map(summary).sort((a, b) => b.updatedAt - a.updatedAt);
  },
  async getChat(id) {
    await sleep(100);
    const c = load().chats.find((x) => x.id === id);
    if (!c) throw new Error('Chat not found');
    return c;
  },
  async createChat() {
    const db = load();
    const chat: ChatFull = { id: uid(), title: 'New chat', updatedAt: Date.now(), messages: [] };
    db.chats.unshift(chat);
    save(db);
    return summary(chat);
  },
  async renameChat(id, title) {
    const db = load();
    const c = db.chats.find((x) => x.id === id);
    if (c) c.title = title.trim() || c.title;
    save(db);
  },
  async deleteChat(id) {
    const db = load();
    db.chats = db.chats.filter((x) => x.id !== id);
    save(db);
  },

  async listModels() {
    return MODELS;
  },

  async uploadMedia(picture) {
    await sleep(400);
    const m: Media = { id: uid(), url: URL.createObjectURL(picture), kind: 'upload', mime: picture.type };
    uploads.set(m.id, m);
    return m;
  },

  // Simulates streaming: first a "thinking" text, then the answer word by word.
  async sendMessage(chatId, text, model, attachments, h, signal, target) {
    const db = load();
    const me = requireMe(db);
    if (me.usedToday >= me.dailyLimit) return h.onError('Daily limit reached.');
    const chat = db.chats.find((c) => c.id === chatId);
    if (!chat) return h.onError('Chat not found');

    me.usedToday += 1;
    const pictures = attachments.map((id) => uploads.get(id)).filter((m): m is Media => !!m);
    const userMsg: Message = { id: uid(), role: 'user', content: text, attachments: pictures.length ? pictures : undefined };
    chat.messages.push(userMsg);
    const basis = text || 'Picture';
    if (chat.title === 'New chat') chat.title = basis.slice(0, 36) + (basis.length > 36 ? '…' : '');
    chat.updatedAt = Date.now();
    save(db);

    if (model === 'image') {
      const started = performance.now();
      if (pictures.length) { h.onStatus('Looking at your picture'); await sleep(900); }
      h.onStatus('Creating your picture');
      await sleep(1500);
      if (signal.aborted) return h.onDone({ thinkSeconds: 1 });
      const prompt = text || 'A fresh version of your picture';
      const made = fakePicture(prompt);
      h.onThinking(prompt);
      h.onMedia(made);
      const thinkSeconds = Math.max(1, Math.round((performance.now() - started) / 1000));
      const db2 = load();
      db2.chats.find((c) => c.id === chatId)?.messages.push({
        id: uid(), role: 'assistant', content: '', thinking: prompt, thinkSeconds, model, attachments: [made],
      });
      save(db2);
      return h.onDone({ thinkSeconds });
    }
    if (model === 'translation') {
      const language = MODELS[2].languages?.find((l) => l.code === target)?.name ?? 'English';
      h.onStatus(`Translating to ${language}`);
      await sleep(600);
      const answer = `[${language}] ${text}`;
      h.onToken(answer);
      h.onThinking(`Translated to ${language}`);
      const db2 = load();
      db2.chats.find((c) => c.id === chatId)?.messages.push({ id: uid(), role: 'assistant', content: answer, thinking: `Translated to ${language}`, model });
      save(db2);
      return h.onDone({ thinkSeconds: 1 });
    }
    if (model === 'video') return h.onError("AI Video isn't available yet: NVIDIA hasn't turned it on for our API key.");

    // Pick a canned answer that loosely matches the question, else rotate.
    const t = text.toLowerCase();
    let pick = ANSWERS[answerIndex++ % ANSWERS.length];
    if (/diagram|structure|mermaid|flow/.test(t)) pick = ANSWERS[1];
    else if (/plan|week|schedule/.test(t)) pick = ANSWERS[2];
    else if (/puzzle|logic/.test(t)) pick = ANSWERS[3];
    else if (/explain|simply|concept/.test(t)) pick = ANSWERS[0];

    const started = performance.now();
    let thinking = '';
    let answer = '';
    const finish = () => {
      // Save whatever we have (also when the user pressed Stop).
      const db2 = load();
      const c2 = db2.chats.find((c) => c.id === chatId);
      if (c2 && answer) {
        c2.messages.push({
          id: uid(), role: 'assistant', content: answer, thinking, model,
          thinkSeconds: Math.max(1, Math.round((performance.now() - started) / 1000)),
        });
        c2.updatedAt = Date.now();
        save(db2);
      }
    };

    try {
      h.onStatus(`Waiting for ${MODELS.find((m) => m.id === model)?.name ?? 'MK-1'}`);
      await sleep(350);
      for (const w of chunkWords(pick.thinking)) {
        if (signal.aborted) throw new DOMException('stopped', 'AbortError');
        thinking += w;
        h.onThinking(thinking);
        await sleep(22);
      }
      const thinkSeconds = Math.max(1, Math.round((performance.now() - started) / 1000));
      await sleep(250);
      for (const w of chunkWords(pick.text)) {
        if (signal.aborted) throw new DOMException('stopped', 'AbortError');
        answer += w;
        h.onToken(answer);
        await sleep(18 + Math.random() * 28);
      }
      finish();
      h.onDone({ thinkSeconds });
    } catch (e) {
      finish();
      if ((e as Error).name === 'AbortError') h.onDone({ thinkSeconds: Math.max(1, Math.round((performance.now() - started) / 1000)) });
      else h.onError('Something went wrong.');
    }
  },

  async getUsage() {
    const db = load();
    const me = requireMe(db);
    return { used: me.usedToday, limit: me.dailyLimit, resetsAt: '12:00 AM' };
  },

  async adminListUsers() {
    await sleep(200);
    const db = load();
    if (requireMe(db).role !== 'admin') throw new Error('Admins only');
    return db.users.map((u) => asAdminUser(db, u));
  },
  // The mock keeps no passwords (any 4+ characters log in), so these only pretend.
  async adminCreateUser(username, password) {
    await sleep(300);
    const db = load();
    const name = username.trim();
    if (db.users.some((u) => u.username.toLowerCase() === name.toLowerCase())) throw new Error('That username is taken.');
    const user: User = { id: uid(), username: name, role: 'user', active: true, usedToday: 0, dailyLimit: DAILY_LIMIT };
    db.users.push(user);
    save(db);
    return { user: { ...asAdminUser(db, user), joinedVia: 'added', createdAt: Date.now() }, password: password || mockPassword() };
  },
  async adminSetPassword(_id, password) {
    await sleep(300);
    return { password: password || mockPassword() };
  },
  async adminDeleteUser(id) {
    const db = load();
    db.users = db.users.filter((u) => u.id !== id || u.role === 'admin');
    save(db);
  },
  async adminToggleUser(id, active) {
    const db = load();
    const u = db.users.find((x) => x.id === id);
    if (u) u.active = active;
    save(db);
  },
  async adminListLogins() {
    await sleep(150);
    const db = load();
    if (requireMe(db).role !== 'admin') throw new Error('Admins only');
    return [...db.logins].sort((a, b) => b.at - a.at);
  },
};
