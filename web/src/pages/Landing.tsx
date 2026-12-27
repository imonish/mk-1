// Public landing page, laid out like the recordings: sky hero with an input card,
// a look at the app, what it does, a join section, footer.
// The phone number is NOT shown here: only on About, after login.
import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, ChevronRight } from 'lucide-react';
import { DAILY_LIMIT, OWNER } from '../config';
import { useAuth } from '../hooks/useAuth';
import { useModels } from '../hooks/useModels';
import { useRevealed } from '../intro';
import SiteHeader from '../components/SiteHeader';
import Composer from '../components/Composer';
import { AiAvatar, Logo, Mark, UserAvatar } from '../components/Logo';

// The opening: once the sky has cleared (see intro.ts), each part of the hero
// rises out of a soft blur, one after another
const rise = (i: number, shown: boolean) => ({
  initial: { opacity: 0, y: 12, filter: 'blur(6px)' },
  animate: shown ? { opacity: 1, y: 0, filter: 'blur(0px)' } : { opacity: 0, y: 12, filter: 'blur(6px)' },
  transition: { duration: 0.8, delay: i * 0.1, ease: [0.22, 1, 0.36, 1] as const },
});

// Later sections fade up once as they scroll into view
function Reveal({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <motion.div className={className} initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.25 }} transition={{ duration: 0.6 }}>
      {children}
    </motion.div>
  );
}

const btnPrimary = 'tx press inline-flex h-11 items-center justify-center gap-2 rounded-full bg-primary px-6 text-[15px] font-medium text-on-primary hover:opacity-90';
const btnGhost = 'tx press inline-flex h-11 items-center justify-center gap-2 rounded-full border border-line-strong px-6 text-[15px] font-medium text-ink hover:bg-raised';

export default function Landing() {
  const { user } = useAuth();
  const nav = useNavigate();
  const [draft, setDraft] = useState('');
  const shown = useRevealed();
  const { models, model, setModel, target, setTarget } = useModels(); // the choice carries over to the chat

  // Typing here starts a real chat: the text waits in this tab while you log in.
  const start = () => {
    if (!draft.trim()) return;
    sessionStorage.setItem('mk1.draft', draft.trim());
    nav('/chat');
  };

  return (
    <div className="min-h-dvh">
      <SiteHeader />

      {/* ───────── Hero ───────── */}
      <section className="flex min-h-[100svh] flex-col items-center justify-center px-4 pb-24 pt-28 text-center">
        <motion.h1 {...rise(0, shown)} className="display text-balance text-[clamp(2.25rem,6.4vw,3.5rem)] leading-[1.1] text-ink">
          Reasoning, by Monish
        </motion.h1>
        <motion.p {...rise(1, shown)} className="mt-4 text-[17px] text-ink-2">A private AI for my close friends.</motion.p>

        <motion.div {...rise(2, shown)} className="mt-10 w-full max-w-[720px] text-left">
          <Composer value={draft} onChange={setDraft} onSend={start} large showNotice={false}
            models={models} model={model} onModelChange={setModel} target={target} onTargetChange={setTarget} />
        </motion.div>

        <motion.div {...rise(3, shown)} className="mt-6 flex flex-wrap items-center justify-center gap-2">
          {user ? (
            <Link to="/chat" className={btnPrimary}>Open chat <ArrowRight size={16} /></Link>
          ) : (
            <>
              <Link to="/login" className={btnPrimary}>Log in</Link>
              <Link to="/signup" className={btnGhost}>Make an account</Link>
            </>
          )}
        </motion.div>
      </section>

      {/* ───────── A look at the app ───────── */}
      <section aria-label="What a chat looks like" className="mx-auto max-w-[1120px] px-4 sm:px-6">
        <Reveal><AppPreview /></Reveal>
      </section>

      {/* ───────── What it does ───────── */}
      <section className="mx-auto max-w-[1120px] px-4 pt-28 sm:px-6 sm:pt-36">
        <Reveal>
          <h2 className="display text-[clamp(1.75rem,4vw,2.5rem)] leading-[1.15]">
            Think it through.<br /><span className="text-ink-3">See how it thought.</span>
          </h2>
        </Reveal>
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          <Reveal className="md:col-span-2"><ReasoningCard /></Reveal>
          <Reveal><CodeCard /></Reveal>
          <Reveal><LimitCard /></Reveal>
          <Reveal className="md:col-span-2"><AccountCard /></Reveal>
        </div>
      </section>

      {/* ───────── Join ───────── */}
      <section className="relative mt-28 overflow-hidden sm:mt-36">
        <div className="grid-lines absolute inset-0" aria-hidden="true" />
        <div className="absolute inset-x-0 bottom-0 h-64 bg-[radial-gradient(50%_100%_at_50%_100%,color-mix(in_srgb,var(--accent)_22%,transparent),transparent)]" aria-hidden="true" />
        <Reveal className="relative mx-auto flex max-w-[640px] flex-col items-center px-4 py-28 text-center sm:py-36">
          <Mark size={36} className="text-accent" />
          <h2 className="display mt-6 text-[clamp(1.75rem,4vw,2.5rem)] leading-[1.15]">{user ? 'Pick up where you left off' : 'New here?'}</h2>
          <p className="mt-3 text-ink-2">{user ? 'Your chats are saved under your name.' : 'Make your account with a username and password. It takes a minute.'}</p>
          <div className="mt-8 flex flex-wrap justify-center gap-2">
            {user ? (
              <Link to="/chat" className={btnPrimary}>Open chat <ArrowRight size={16} /></Link>
            ) : (
              <>
                <Link to="/signup" className={btnPrimary}>Make an account</Link>
                <Link to="/login" className={btnGhost}>Log in</Link>
              </>
            )}
          </div>
        </Reveal>
      </section>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-[1120px] flex-col items-start justify-between gap-4 px-4 py-8 text-sm text-ink-3 sm:flex-row sm:items-center sm:px-6">
          <Logo />
          <p>
            Built by {OWNER.name}
            {OWNER.email && (
              <>
                {' · '}
                <a href={`mailto:${OWNER.email}`} className="tx rounded underline-offset-4 hover:text-ink hover:underline">{OWNER.email}</a>
              </>
            )}
          </p>
        </div>
      </footer>
    </div>
  );
}

/* ───────────── The pieces below are drawings of the real interface, not screenshots ───────────── */

function AppPreview() {
  const chats = ['How a rainbow forms', 'Plan for exam week', 'React folder structure', 'Sudoku, row by row'];
  return (
    <div className="overflow-hidden rounded-[20px] border border-line bg-surface shadow-[var(--shadow-md)]" aria-hidden="true">
      <div className="flex h-[460px] sm:h-[520px]">
        {/* sidebar */}
        <div className="hidden w-56 shrink-0 flex-col border-r border-line bg-raised/40 p-3 md:flex">
          <div className="px-1 py-1.5"><Logo /></div>
          <div className="mt-3 flex h-9 items-center justify-center rounded-[10px] bg-accent-soft text-sm font-medium text-accent-ink">New chat</div>
          <p className="mt-5 px-2 text-xs text-ink-3">Today</p>
          <div className="mt-1.5 space-y-0.5">
            {chats.map((c, i) => (
              <div key={c} className={`truncate rounded-lg px-2 py-2 text-[13px] ${i === 2 ? 'bg-raised text-ink' : 'text-ink-2'}`}>{c}</div>
            ))}
          </div>
        </div>
        {/* conversation */}
        <div className="relative flex min-w-0 flex-1 flex-col">
          <div className="flex-1 divide-y divide-line overflow-hidden px-5 pt-1 sm:px-10">
            <div className="flex gap-3 py-5">
              <UserAvatar name="arun" size={26} />
              <div className="min-w-0 flex-1 text-sm leading-relaxed text-ink">
                <p className="flex h-[26px] items-center font-medium">arun</p>
                <p className="mt-1">How should I lay out a small React app?</p>
              </div>
            </div>
            <div className="flex gap-3 py-5">
              <AiAvatar size={26} />
              <div className="min-w-0 flex-1 text-sm leading-relaxed text-ink">
                <p className="flex h-[26px] items-center font-medium">MK-1</p>
                <p className="mt-1 flex items-center gap-1 text-[13px] text-ink-3">Thought for 4 seconds <ChevronRight size={13} /></p>
                <p className="mt-3">Keep pages, parts and data apart. Here is the shape I'd start with:</p>
                <TreeDiagram />
              </div>
            </div>
          </div>
          {/* composer */}
          <div className="px-4 pb-4 sm:px-10">
            <div className="flex items-center justify-between rounded-[18px] border border-line bg-surface px-4 py-3 shadow-[var(--shadow-sm)]">
              <span className="text-sm text-ink-3">Ask MK-1 anything</span>
              <span className="grid h-7 w-7 place-items-center rounded-full bg-line-strong" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function TreeDiagram() {
  const node = (x: number, y: number, w: number, label: string) => (
    <g key={label}>
      <rect x={x} y={y} width={w} height={30} rx={8} fill="var(--diagram-node)" stroke="var(--diagram-border)" />
      <text x={x + w / 2} y={y + 19.5} textAnchor="middle" fontSize="12" fill="var(--ink)">{label}</text>
    </g>
  );
  return (
    <svg viewBox="0 0 360 120" className="mt-4 w-full max-w-[420px]" fontFamily="inherit">
      <g stroke="var(--diagram-line)" fill="none" strokeWidth="1">
        <path d="M180 34 V58 H60 V82" />
        <path d="M180 58 V82" />
        <path d="M180 58 H300 V82" />
      </g>
      {node(130, 4, 100, 'src')}
      {node(15, 82, 90, 'pages')}
      {node(130, 82, 100, 'components')}
      {node(255, 82, 90, 'api')}
    </svg>
  );
}

const card = 'h-full rounded-2xl border border-line bg-surface p-6 shadow-[var(--shadow-sm)] sm:p-8';

function ReasoningCard() {
  const steps = ['Three friends, three pets, one each.', 'Bala has the fish, so the cat and dog are left.', 'Asha can’t have the dog, so Asha has the cat.'];
  return (
    <div className={`${card} grid gap-8 sm:grid-cols-2`}>
      <div>
        <h3 className="text-lg font-medium">It shows its thinking</h3>
        <p className="mt-2 text-ink-2">MK-1 works the problem out before it answers. Open the thought to check every step.</p>
      </div>
      <div className="text-sm" aria-hidden="true">
        <p className="flex items-center gap-1 text-[13px] text-ink-3">Thought for 6 seconds <ChevronRight size={13} className="rotate-90" /></p>
        <ol className="mt-3 space-y-2 border-l border-line-strong pl-4 text-ink-3">
          {steps.map((s) => <li key={s}>{s}</li>)}
        </ol>
        <p className="mt-4 text-ink">Asha has the cat, Bala the fish, Chitra the dog.</p>
      </div>
    </div>
  );
}

function CodeCard() {
  return (
    <div className={card}>
      <h3 className="text-lg font-medium">Diagrams and code</h3>
      <p className="mt-2 text-ink-2">Ask for a diagram and it draws one. Code comes highlighted and ready to copy.</p>
      <pre className="codeblock mt-6 overflow-hidden rounded-xl px-4 py-3 font-mono text-[12.5px] leading-relaxed" aria-hidden="true">
        <code>
          <span className="hljs-keyword">def</span> <span className="hljs-title">greet</span>(<span className="hljs-params">name</span>):{'\n'}
          {'    '}<span className="hljs-keyword">return</span> <span className="hljs-string">f"Hi, {'{'}name{'}'}"</span>
        </code>
      </pre>
    </div>
  );
}

function LimitCard() {
  return (
    <div className={card}>
      <p className="display text-[56px] leading-none text-ink">{DAILY_LIMIT}</p>
      <h3 className="mt-5 text-lg font-medium">Messages a day</h3>
      <p className="mt-2 text-ink-2">Each friend gets {DAILY_LIMIT} a day. The count resets at midnight.</p>
    </div>
  );
}

function AccountCard() {
  return (
    <div className={`${card} grid items-center gap-8 sm:grid-cols-2`}>
      <div>
        <h3 className="text-lg font-medium">Your own account</h3>
        <p className="mt-2 text-ink-2">Pick a username and a password, and you’re in. Your chats stay under your name.</p>
      </div>
      <div className="space-y-2" aria-hidden="true">
        <div className="flex h-11 items-center justify-between rounded-[10px] border border-line bg-raised/50 px-4">
          <span className="text-sm text-ink-3">Username</span>
          <span className="text-sm text-ink">arun</span>
        </div>
        <div className="flex h-11 items-center justify-between rounded-[10px] border border-line bg-raised/50 px-4">
          <span className="text-sm text-ink-3">Password</span>
          <span className="text-sm tracking-[0.2em] text-ink">••••••••</span>
        </div>
      </div>
    </div>
  );
}
