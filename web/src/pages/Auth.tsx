// Log in and Join, one page (the route decides which).
// Every account has a username and a password. Anyone can join: no invite code needed.
// Each attempt, right or wrong, is recorded so the admin can see who signed in (Admin → Recent sign-ins).
import { useId, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { AlertCircle, Eye, EyeOff, Loader2 } from 'lucide-react';
import { Padlock, Vault } from '@lucasmarkes/hairline/react';
import { useAuth } from '../hooks/useAuth';
import { useSettings } from '../hooks/useSettings';
import { USE_MOCK } from '../config';
import { useRevealed } from '../intro';
import SiteHeader from '../components/SiteHeader';

function Field({ label, type = 'text', value, onChange, error, autoComplete, hint, mono }: {
  label: string; type?: string; value: string; onChange: (v: string) => void;
  error?: string; autoComplete?: string; hint?: string; mono?: boolean;
}) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const isPassword = type === 'password';
  const note = error || hint;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-ink">{label}</label>
      <div className="relative">
        <input
          id={id}
          type={isPassword && shown ? 'text' : type}
          value={value}
          autoComplete={autoComplete}
          spellCheck={false}
          autoCapitalize="none"
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={!!error}
          aria-describedby={note ? id + '-note' : undefined}
          className={`tx h-11 w-full rounded-[10px] border bg-transparent px-3.5 text-[15px] text-ink outline-none placeholder:text-ink-3 focus:border-accent focus:shadow-[0_0_0_3px_var(--accent-soft)] focus-visible:outline-none ${isPassword ? 'pr-11' : ''} ${mono ? 'font-mono uppercase tracking-[0.15em]' : ''} ${error ? 'border-danger' : 'border-line-strong'}`}
        />
        {isPassword && (
          <button type="button" onClick={() => setShown((s) => !s)} aria-label={shown ? 'Hide password' : 'Show password'}
            className="tx absolute inset-y-0 right-1 my-auto grid h-9 w-9 place-items-center rounded-md text-ink-3 hover:text-ink">
            {shown ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        )}
      </div>
      {note && <p id={id + '-note'} className={`mt-1.5 text-[13px] ${error ? 'text-danger' : 'text-ink-3'}`}>{note}</p>}
    </div>
  );
}

export default function Auth({ mode }: { mode: 'login' | 'signup' }) {
  const { user, login, signup } = useAuth();
  const { reduceMotion } = useSettings();
  const nav = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [tried, setTried] = useState(false); // show mistakes only after the first try
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState('');
  const [readout, setReadout] = useState('');
  const shown = useRevealed(); // wait for the opening flight to clear the sky
  const hasDraft = !!sessionStorage.getItem('mk1.draft');

  if (user) return <Navigate to="/chat" replace />;
  const isSignup = mode === 'signup';

  const errors = {
    username: !username.trim()
      ? 'Enter your username.'
      : isSignup && !/^[a-zA-Z0-9_]{3,20}$/.test(username.trim()) ? 'Use 3 to 20 letters, numbers or _' : '',
    password: !password ? 'Enter your password.' : isSignup && password.length < 6 ? 'Use at least 6 characters.' : '',
    confirm: isSignup && confirm !== password ? 'The two passwords are different.' : '',
  };
  const hasErrors = Object.values(errors).some(Boolean);
  const show = (k: keyof typeof errors) => (tried ? errors[k] : '');

  async function submit(e: FormEvent) {
    e.preventDefault();
    setTried(true);
    setServerError('');
    if (hasErrors) return;
    setBusy(true);
    try {
      if (isSignup) await signup(username.trim(), password);
      else await login(username.trim(), password);
      nav('/chat', { replace: true });
    } catch (err) {
      setServerError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  // hairline figures: a padlock for logging in, a vault door for joining
  const Figure = isSignup ? Vault : Padlock;

  return (
    <div className="min-h-dvh">
      <SiteHeader />
      <main className="grid min-h-dvh place-items-center px-4 pb-12 pt-24">
        <motion.div
          initial={{ opacity: 0, y: 12, filter: 'blur(6px)' }}
          animate={shown ? { opacity: 1, y: 0, filter: 'blur(0px)' } : { opacity: 0, y: 12, filter: 'blur(6px)' }}
          transition={{ duration: 0.7 }}
          className="grid w-full max-w-[880px] overflow-hidden rounded-[20px] border border-line bg-surface shadow-[var(--shadow-md)] md:grid-cols-[1.05fr_1fr]"
        >
          {/* Line drawing that answers the pointer */}
          <div className="figure hidden flex-col justify-between gap-6 border-r border-line p-8 md:flex">
            <p className="text-sm text-ink-2">{isSignup ? 'Pick a name and a password, and you’re in.' : 'Your chats stay under your name.'}</p>
            <Figure key={mode} className="w-full" intensity={0.6} play={!reduceMotion}
              label={isSignup ? 'A vault door that opens when its dial is turned' : 'A padlock whose shackle opens as the pointer comes near'}
              onRead={setReadout} />
            <p className="h-4 truncate font-mono text-xs text-ink-3" aria-hidden="true">{readout}</p>
          </div>

          <form onSubmit={submit} noValidate className="flex flex-col p-6 sm:p-10">
            <h1 className="display text-[28px] leading-tight">{isSignup ? 'Make your account' : 'Log in'}</h1>
            <p className="mt-2 text-[15px] text-ink-2">
              {isSignup ? 'Pick a username and password. That’s all it takes.' : 'Use the username and password you made.'}
            </p>
            {hasDraft && !isSignup && (
              <p className="mt-4 rounded-[10px] bg-accent-soft px-3.5 py-2.5 text-sm text-accent-ink">Your message will be waiting after you log in.</p>
            )}

            <div className="mt-7 space-y-4">
              {serverError && (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} role="alert"
                  className="flex items-start gap-2 rounded-[10px] border border-danger/30 bg-danger/10 px-3.5 py-2.5 text-sm text-danger">
                  <AlertCircle size={16} className="mt-0.5 shrink-0" /> {serverError}
                </motion.div>
              )}
              <Field label="Username" value={username} onChange={setUsername} error={show('username')} autoComplete="username"
                hint={isSignup ? '3 to 20 letters, numbers or _' : USE_MOCK ? 'Demo: monish (admin), arun or divya, with any password of 4+ characters' : undefined} />
              <Field label="Password" type="password" value={password} onChange={setPassword} error={show('password')}
                autoComplete={isSignup ? 'new-password' : 'current-password'} />
              {isSignup && (
                <Field label="Confirm password" type="password" value={confirm} onChange={setConfirm} error={show('confirm')} autoComplete="new-password" />
              )}
            </div>

            <button type="submit" disabled={busy}
              className="tx press mt-7 flex h-11 w-full items-center justify-center gap-2 rounded-[10px] bg-primary text-[15px] font-medium text-on-primary hover:opacity-90 disabled:opacity-60">
              {busy && <Loader2 size={17} className="animate-spin" />}
              {busy ? (isSignup ? 'Making your account' : 'Logging in') : isSignup ? 'Make account' : 'Log in'}
            </button>
            <p className="mt-5 text-center text-sm text-ink-3">
              {isSignup ? 'Already have an account? ' : 'New here? '}
              <Link to={isSignup ? '/login' : '/signup'} className="tx rounded font-medium text-accent-ink underline-offset-4 hover:underline">
                {isSignup ? 'Log in' : 'Make an account'}
              </Link>
            </p>
          </form>
        </motion.div>
      </main>
    </div>
  );
}
