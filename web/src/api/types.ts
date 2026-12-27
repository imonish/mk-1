// Shared data shapes. The FastAPI backend should return the same JSON.
export interface User {
  id: string;
  username: string;
  role: 'admin' | 'user';
  active: boolean;
  usedToday: number;
  dailyLimit: number;
}

// An account as the admin sees it on the People page.
export interface AdminUser extends User {
  createdAt: number | null; // ms since epoch
  joinedVia: 'owner' | 'added' | 'signup' | 'invite' | null; // added = made by the admin; invite = older accounts
  inviteCode: string | null; // older accounts only: the invite code they joined with
  lastSeen: number | null; // last good sign-in, ms since epoch
}

export interface ChatSummary {
  id: string;
  title: string;
  updatedAt: number; // ms since epoch
}

// A picture or video in a chat: one you added, or one AI Image / AI Video made.
export interface Media {
  id: string;
  url: string; // where to load it; only its owner (and the admin) can
  kind: 'upload' | 'image' | 'video'; // upload = added in the chat box
  mime: string; // e.g. "image/jpeg", "video/mp4"
  width?: number | null;
  height?: number | null;
}

export interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  thinking?: string; // answers from AI Image: the prompt it used; from Translation: "Translated to French"
  thinkSeconds?: number; // answers from AI Image / AI Video: how long making it took
  model?: string; // answers: which model wrote it ("reasoning", "coding", "image" or "video")
  status?: string; // while waiting, before the model starts, e.g. "Waiting for Nemotron 3 Ultra" (never saved)
  attachments?: Media[]; // your picture, or the picture / video MK-1 made
}

// A language Translation can translate into
export interface Language {
  code: string; // e.g. "fr", "zh-cn"
  name: string; // e.g. "French"
}

// A model people can pick in the chat box.
export interface ModelInfo {
  id: string; // "reasoning" | "coding" | "translation" | "image" | "video"
  name: string; // e.g. "Nemotron 3 Ultra"
  description: string;
  ready: boolean; // false when its API key isn't set on the server (or NVIDIA hasn't turned it on)
  kind: 'chat' | 'translate' | 'image' | 'video'; // chat = answers in words; image / video = makes one
  languages?: Language[]; // Translation: the languages it knows
}

export interface ChatFull extends ChatSummary {
  messages: Message[];
}

export interface Usage {
  used: number;
  limit: number;
  resetsAt: string; // human text, e.g. "12:00 AM"
}

// One sign-in attempt, kept so the admin can see who is using MK-1.
export interface LoginEvent {
  id: string;
  username: string;
  at: number; // ms since epoch
  device: string; // e.g. "Chrome on Windows"
  ok: boolean; // false = wrong password or disabled account
}

// Callbacks used while an answer is streaming in.
export interface StreamHandlers {
  onStatus: (text: string) => void; // before the model starts: "Waiting for Nemotron 3 Ultra", "...is busy. Trying again"
  onThinking: (text: string) => void; // full thinking text so far
  onToken: (text: string) => void; // full answer text so far
  onMedia: (media: Media) => void; // a picture or video AI Image / AI Video made
  onDone: (info: { thinkSeconds: number }) => void;
  onError: (message: string) => void;
}

// Every function the UI needs. mock.ts and real.ts both implement this.
export interface Api {
  login(username: string, password: string): Promise<User>;
  signup(username: string, password: string): Promise<User>;
  logout(): Promise<void>;
  getMe(): Promise<User | null>;
  listChats(): Promise<ChatSummary[]>;
  getChat(id: string): Promise<ChatFull>;
  createChat(): Promise<ChatSummary>;
  renameChat(id: string, title: string): Promise<void>;
  deleteChat(id: string): Promise<void>;
  listModels(): Promise<ModelInfo[]>;
  // A picture from the chat box (JPEG, PNG or WebP). Send its id with the message.
  uploadMedia(picture: Blob): Promise<Media>;
  // target: Translation's language, picked in the chat box (e.g. "fr")
  sendMessage(chatId: string, text: string, model: string, attachments: string[], h: StreamHandlers, signal: AbortSignal, target?: string): Promise<void>;
  getUsage(): Promise<Usage>;
  adminListUsers(): Promise<AdminUser[]>;
  adminToggleUser(id: string, active: boolean): Promise<void>;
  adminListLogins(): Promise<LoginEvent[]>;
  // Leave the password out and the server makes an easy one. It comes back once, to send on.
  adminCreateUser(username: string, password?: string): Promise<{ user: AdminUser; password: string }>;
  adminSetPassword(id: string, password?: string): Promise<{ password: string }>;
  adminDeleteUser(id: string): Promise<void>;
}
