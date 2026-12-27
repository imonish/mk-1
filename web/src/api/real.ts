// Real backend client (FastAPI). Used when USE_MOCK = false in config.ts.
// Endpoints below are a suggestion — rename them to match your backend.
import { API_URL } from '../config';
import type { Api, StreamHandlers } from './types';

const OFFLINE = "MK-1's server isn't answering right now. Please try again in a minute.";

// Turn a failed response into one short sentence for the screen.
async function errorText(res: Response): Promise<string> {
  let msg = res.status >= 500 ? OFFLINE : res.statusText || 'Something went wrong.';
  try {
    const detail = (await res.json()).detail;
    if (typeof detail === 'string') msg = detail;
    else if (Array.isArray(detail) && detail[0]?.msg) msg = detail[0].msg; // FastAPI form checks
  } catch { /* not json */ }
  return msg;
}

async function req<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      credentials: 'include', // send the login cookie
      headers: { 'Content-Type': 'application/json' },
      ...init,
    });
  } catch {
    throw new Error(OFFLINE); // no network, or the server is down
  }
  if (!res.ok) throw new Error(await errorText(res));
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}
const post = <T>(p: string, body?: unknown) => req<T>(p, { method: 'POST', body: JSON.stringify(body ?? {}) });

export const realApi: Api = {
  login: (username, password) => post('/auth/login', { username, password }),
  signup: (username, password) => post('/auth/signup', { username, password }),
  logout: () => post('/auth/logout'),
  getMe: async () => {
    try { return await req('/auth/me'); } catch { return null; }
  },
  listChats: () => req('/chats'),
  getChat: (id) => req(`/chats/${id}`),
  createChat: () => post('/chats'),
  renameChat: (id, title) => req(`/chats/${id}`, { method: 'PATCH', body: JSON.stringify({ title }) }),
  deleteChat: (id) => req(`/chats/${id}`, { method: 'DELETE' }),
  getUsage: () => req('/usage'),
  listModels: () => req('/models'),
  // The body is the picture itself
  uploadMedia: (picture) => req('/media', {
    method: 'POST', headers: { 'Content-Type': picture.type || 'application/octet-stream' }, body: picture,
  }),
  adminListUsers: () => req('/admin/users'),
  adminToggleUser: (id, active) => req(`/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify({ active }) }),
  // The backend records every sign-in attempt; this lists the newest first.
  adminListLogins: () => req('/admin/logins'),
  adminCreateUser: (username, password) => post('/admin/users', { username, password: password ?? '' }),
  adminSetPassword: (id, password) => post(`/admin/users/${id}/password`, { password: password ?? '' }),
  adminDeleteUser: (id) => req(`/admin/users/${id}`, { method: 'DELETE' }),

  // Streaming over Server-Sent Events (fetch + ReadableStream so we can POST a body).
  // Expected events:  event: status | thinking | token | media | error    data: {"text": "...", "media": {...}}
  async sendMessage(chatId, text, model, attachments, h: StreamHandlers, signal, target) {
    const begun = performance.now();
    let started = 0; // when the model starts (first thinking or answer piece), not the queue wait
    let thought = 0; // seconds of thinking, set when the answer starts
    let made = false; // AI Image / AI Video sent a file: its time is the whole wait
    let thinking = '';
    let answer = '';
    const seconds = () => Math.max(1, Math.round((performance.now() - (made ? begun : started || performance.now())) / 1000));
    try {
      const res = await fetch(`${API_URL}/chats/${chatId}/messages`, {
        method: 'POST', credentials: 'include', signal,
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
        body: JSON.stringify({ content: text, model, attachments, target }),
      });
      if (!res.ok || !res.body) throw new Error(res.ok ? OFFLINE : await errorText(res));
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const frames = buf.split('\n\n');
        buf = frames.pop() ?? '';
        for (const f of frames) {
          const ev = /^event: (.*)$/m.exec(f)?.[1];
          const data = /^data: (.*)$/m.exec(f)?.[1];
          if (!ev || !data) continue;
          const msg = JSON.parse(data);
          const t: string = msg.text ?? '';
          if (ev === 'status') { h.onStatus(t); continue; }
          if (ev === 'media') { made = true; h.onMedia(msg.media); continue; }
          if (ev === 'thinking' || ev === 'token') started ||= performance.now();
          if (ev === 'thinking') { thinking += t; h.onThinking(thinking); }
          else if (ev === 'token') { thought ||= seconds(); answer += t; h.onToken(answer); }
          else if (ev === 'error') return h.onError(t);
        }
      }
      h.onDone({ thinkSeconds: (!made && thought) || seconds() });
    } catch (e) {
      if ((e as Error).name === 'AbortError') h.onDone({ thinkSeconds: (!made && thought) || seconds() });
      // A TypeError here is the browser's "Failed to fetch": the network dropped.
      else h.onError(e instanceof TypeError ? 'Connection lost. Please try again.' : (e as Error).message || 'Connection lost.');
    }
  },
};
