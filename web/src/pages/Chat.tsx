// The chat screen: history on the left, the conversation in the middle, the input card below.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Hourglass, PanelLeftOpen, SquarePen } from 'lucide-react';
import { api, type ChatSummary, type Media, type Message, type Usage } from '../api';
import { useAuth } from '../hooks/useAuth';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useModels } from '../hooks/useModels';
import { shrinkPicture } from '../lib/pictures';
import Composer, { type ComposerPicture } from '../components/Composer';
import MessageView from '../components/MessageView';
import SettingsModal from '../components/SettingsModal';
import Sidebar from '../components/Sidebar';
import ThemeSwitch from '../components/ThemeSwitch';
import { AiAvatar } from '../components/Logo';

const SUGGESTIONS = [
  'Explain a concept simply',
  'Solve a logic puzzle',
  'Draw a project structure diagram',
  'Help me plan my week',
];
const CODING_SUGGESTIONS = [
  'Write a Python function to check a strong password',
  'Build a to-do list in HTML, CSS and JavaScript',
  'Explain async/await in JavaScript',
  'Write unit tests for a palindrome function',
];
const IMAGE_SUGGESTIONS = [
  'A cosy cabin in the snow at night',
  'A watercolour of a busy tea stall',
  'A robot reading in a quiet library',
  'A logo for a coffee shop called MK Brew',
];
const TRANSLATE_SUGGESTIONS = [
  'To Hindi: Good morning, how are you?',
  'To Japanese: Where is the train station?',
  'To French: Thank you for your help!',
  'To English: ¿Dónde está la biblioteca?',
];
const VIDEO_SUGGESTIONS = [
  'Waves rolling onto a beach at sunset',
  'A drone flight over a misty forest',
  'A paper boat floating down a stream',
  'Clouds racing over mountains',
];

// A picture added in the chat box, on its way up or ready to send
interface Picture extends ComposerPicture {
  media?: Media;
}

const iconBtn = 'tx grid h-9 w-9 place-items-center rounded-lg text-ink-3 hover:bg-raised hover:text-ink';

export default function Chat() {
  const { id } = useParams();
  const nav = useNavigate();
  const { user, logout } = useAuth();
  const mobile = useMediaQuery('(max-width: 767px)');
  const { models, model, setModel, target, setTarget } = useModels();

  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [usage, setUsage] = useState<Usage | null>(null);
  // A message typed on the landing page arrives here, ready to send
  const [input, setInput] = useState(() => sessionStorage.getItem('mk1.draft') ?? '');
  const [generating, setGenerating] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(() => window.innerWidth >= 768);
  const [settings, setSettings] = useState(false);
  const [picture, setPicture] = useState<Picture | null>(null);
  const pickRef = useRef(0); // the newest picture: an older upload that finishes late is ignored

  const abortRef = useRef<AbortController | null>(null);
  const activeIdRef = useRef<string | undefined>(id); // chat we are currently showing
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true); // auto-scroll only while the user is near the bottom

  const refreshChats = useCallback(() => api.listChats().then(setChats), []);
  const refreshUsage = useCallback(() => api.getUsage().then(setUsage), []);

  useEffect(() => {
    sessionStorage.removeItem('mk1.draft');
    refreshChats();
    refreshUsage();
  }, [refreshChats, refreshUsage]);

  // Load a chat when the URL changes (skip if we just created it ourselves).
  useEffect(() => {
    if (id === activeIdRef.current && messages.length) return;
    activeIdRef.current = id;
    abortRef.current?.abort();
    setGenerating(false);
    if (!id) { setMessages([]); return; }
    api.getChat(id).then((c) => setMessages(c.messages)).catch(() => nav('/chat', { replace: true }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Sidebar: open beside the chat on desktop, a closed drawer on phones
  useEffect(() => setSidebarOpen(!mobile), [mobile]);

  // Esc closes the drawer on phones
  useEffect(() => {
    if (!mobile || !sidebarOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setSidebarOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobile, sidebarOpen]);

  // Keep the newest text in view while streaming.
  useEffect(() => {
    const el = scrollRef.current;
    if (el && stickRef.current) el.scrollTo({ top: el.scrollHeight });
  }, [messages]);

  const limitReached = !!usage && usage.used >= usage.limit;

  // Add a picture: made smaller in the browser, then sent up right away so Send is instant
  async function pickPicture(file: File) {
    const token = ++pickRef.current;
    const preview = URL.createObjectURL(file);
    setPicture((old) => {
      if (old) URL.revokeObjectURL(old.preview);
      return { preview, status: 'uploading' };
    });
    const update = (p: Partial<Picture>) => {
      if (token === pickRef.current) setPicture((old) => (old ? { ...old, ...p } : old));
    };
    try {
      const media = await api.uploadMedia(await shrinkPicture(file));
      update({ status: 'ready', media });
    } catch (e) {
      update({ status: 'error', error: (e as Error).message || "That picture couldn't be added." });
    }
  }
  function removePicture() {
    pickRef.current++;
    setPicture((old) => {
      if (old) URL.revokeObjectURL(old.preview);
      return null;
    });
  }

  // again = regenerate: the last question once more, with its picture (if it had one)
  async function send(text: string, again?: Media[]) {
    text = text.trim();
    const regen = again !== undefined;
    if (!regen && picture && picture.status !== 'ready') return; // still on its way, or it failed
    const pictures = again ?? (picture?.media ? [picture.media] : []);
    if ((!text && !pictures.length) || generating || limitReached) return;
    let chatId = activeIdRef.current;
    if (!chatId) {
      const c = await api.createChat();
      chatId = c.id;
      activeIdRef.current = chatId;
      nav(`/chat/${chatId}`, { replace: true });
    }
    stickRef.current = true;
    const aiId = 'a' + Date.now();
    setInput('');
    if (!regen) removePicture();
    setMessages((m) => [
      ...m,
      ...(regen ? [] : [{ id: 'u' + Date.now(), role: 'user' as const, content: text, attachments: pictures.length ? pictures : undefined }]),
      { id: aiId, role: 'assistant' as const, content: '', thinking: '', model: model.id },
    ]);
    setGenerating(true);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const patch = (p: Partial<Message>) => setMessages((m) => m.map((x) => (x.id === aiId ? { ...x, ...p } : x)));

    await api.sendMessage(chatId, text, model.id, pictures.map((p) => p.id), {
      onStatus: (t) => patch({ status: t }),
      onThinking: (t) => patch({ thinking: t, status: undefined }),
      onToken: (t) => patch({ content: t, status: undefined }),
      onMedia: (media) => setMessages((m) => m.map((x) => (x.id === aiId
        ? { ...x, status: undefined, attachments: [...(x.attachments ?? []), media] } : x))),
      onDone: ({ thinkSeconds }) => { patch({ thinkSeconds }); setGenerating(false); refreshChats(); refreshUsage(); },
      onError: (msg) => { patch({ content: `Something went wrong: ${msg}` }); setGenerating(false); refreshUsage(); },
    }, ctrl.signal, model.kind === 'translate' ? target : undefined);
  }

  function regenerate() {
    const lastUser = [...messages].reverse().find((m) => m.role === 'user');
    if (!lastUser) return;
    setMessages((m) => m.slice(0, -1)); // drop the old answer
    send(lastUser.content, (lastUser.attachments ?? []).filter((a) => a.kind === 'upload'));
  }

  const newChat = () => {
    abortRef.current?.abort();
    activeIdRef.current = undefined;
    setMessages([]);
    setGenerating(false);
    nav('/chat');
    if (mobile) setSidebarOpen(false);
  };
  const select = (cid: string) => { nav(`/chat/${cid}`); if (mobile) setSidebarOpen(false); };

  async function remove(cid: string) {
    await api.deleteChat(cid);
    if (cid === id) newChat();
    refreshChats();
  }
  async function rename(cid: string, title: string) {
    setChats((l) => l.map((c) => (c.id === cid ? { ...c, title } : c)));
    await api.renameChat(cid, title);
  }

  if (!user) return null;
  const empty = messages.length === 0;
  const lastIdx = messages.length - 1;
  const title = chats.find((c) => c.id === id)?.title;

  const composer = limitReached ? (
    <div className="rounded-[20px] border border-line bg-surface p-6 text-center shadow-[var(--shadow-md)]">
      <Hourglass size={20} strokeWidth={1.75} className="mx-auto mb-3 text-ink-3" />
      <h2 className="font-medium">You've used all {usage?.limit} messages for today</h2>
      <p className="mt-1 text-sm text-ink-2">They come back at {usage?.resetsAt}.</p>
    </div>
  ) : (
    <Composer value={input} onChange={setInput} onSend={() => send(input)} onStop={() => abortRef.current?.abort()}
      generating={generating} large={empty} usage={usage} autoFocus={!mobile}
      models={models} model={model} onModelChange={setModel} target={target} onTargetChange={setTarget}
      picture={picture} onPickPicture={pickPicture} onRemovePicture={removePicture} />
  );
  const coding = model.id === 'coding';
  const modelName = (mid?: string) => models.find((m) => m.id === mid)?.name;
  const kindOf = (mid?: string) => models.find((m) => m.id === mid)?.kind;
  const heading = model.kind === 'translate' ? "Hi, I'm MK-1. What shall we translate?"
    : model.kind === 'image' ? "Hi, I'm MK-1. What shall we create?"
    : model.kind === 'video' ? "Hi, I'm MK-1. What shall we film?"
      : coding ? "Hi, I'm MK-1. What shall we build?" : "Hi, I'm MK-1. What shall we think about?";
  const suggestions = model.kind === 'translate' ? TRANSLATE_SUGGESTIONS
    : model.kind === 'image' ? IMAGE_SUGGESTIONS : model.kind === 'video' ? VIDEO_SUGGESTIONS
    : coding ? CODING_SUGGESTIONS : SUGGESTIONS;

  const sidebar = (
    <Sidebar chats={chats} activeId={id} user={user} usage={usage} mobile={mobile}
      onClose={() => setSidebarOpen(false)} onNew={newChat} onSelect={select} onRename={rename} onDelete={remove}
      onSettings={() => setSettings(true)} />
  );

  return (
    <div className="flex h-dvh">
      {/* Desktop: beside the chat. Phone: a drawer over it. */}
      {!mobile && sidebarOpen && <div className="h-full shrink-0">{sidebar}</div>}
      <AnimatePresence>
        {mobile && sidebarOpen && (
          <>
            <motion.div key="scrim" className="fixed inset-0 z-40 bg-[var(--scrim)]" onClick={() => setSidebarOpen(false)}
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} />
            <motion.div key="drawer" className="fixed inset-y-0 left-0 z-50 bg-bg"
              initial={{ x: '-100%' }} animate={{ x: 0 }} exit={{ x: '-100%' }} transition={{ duration: 0.3 }}>
              {sidebar}
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-1 px-2 sm:px-3">
          {(!sidebarOpen || mobile) && (
            <button type="button" onClick={() => setSidebarOpen(true)} aria-label="Open sidebar" className={iconBtn}>
              <PanelLeftOpen size={18} strokeWidth={1.75} />
            </button>
          )}
          {(!sidebarOpen || mobile) && (
            <button type="button" onClick={newChat} aria-label="New chat" className={iconBtn}>
              <SquarePen size={17} strokeWidth={1.75} />
            </button>
          )}
          <p className="min-w-0 flex-1 truncate px-2 text-center text-sm font-medium text-ink-2 md:text-left">{title ?? ''}</p>
          <ThemeSwitch />
        </header>

        {empty ? (
          // Empty state: greeting and the input card in the middle
          <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-4 pb-8">
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}
              className="w-full max-w-[720px]">
              <div className="mb-8 flex flex-col items-center gap-5 text-center">
                <AiAvatar size={44} />
                <h1 className="display text-balance text-[clamp(1.5rem,4.2vw,2rem)] leading-tight">
                  {heading}
                </h1>
              </div>
              {composer}
              {!limitReached && !picture && (
                <div className="mt-6 flex flex-wrap justify-center gap-2">
                  {suggestions.map((s) => (
                    <button key={s} type="button" onClick={() => send(s)}
                      className="tx press h-9 rounded-full border border-line bg-surface/60 px-4 text-sm text-ink-2 hover:border-line-strong hover:text-ink">
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </motion.div>
          </div>
        ) : (
          <>
            <div ref={scrollRef} className="flex-1 overflow-y-auto"
              onScroll={(e) => { const el = e.currentTarget; stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120; }}>
              <div className="mx-auto w-full max-w-[760px] divide-y divide-line px-4 pb-4 sm:px-6" aria-live="polite">
                {messages.map((m, i) => (
                  <MessageView key={m.id} message={m} userName={user.username} isLast={i === lastIdx}
                    modelName={m.role === 'assistant' ? modelName(m.model) : undefined}
                    kind={m.role === 'assistant' ? kindOf(m.model) : undefined}
                    streaming={generating && i === lastIdx && m.role === 'assistant'} onRegenerate={regenerate} />
                ))}
              </div>
            </div>
            <div className="mx-auto w-full max-w-[760px] px-3 pb-3 sm:px-6 sm:pb-4">{composer}</div>
          </>
        )}
      </main>

      <SettingsModal open={settings} onClose={() => setSettings(false)} onLogout={async () => { await logout(); nav('/'); }} />
    </div>
  );
}
