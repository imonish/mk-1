// People (admin only): every account, how and when it was made, and full control over it:
// add a person, give someone a new password, turn an account off, or delete it.
// Passwords are stored scrambled, so they can't be shown here, only replaced.
import { useEffect, useId, useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import { AlertCircle, Check, Copy, KeyRound, Loader2, Trash2, UserPlus, X } from 'lucide-react';
import { api, type AdminUser } from '../api';
import SiteHeader from '../components/SiteHeader';
import AdminNav from '../components/AdminNav';
import Dialog from '../components/Dialog';
import Toggle from '../components/Toggle';
import { day, exact, panel, when } from '../admin';

const field =
  'tx h-11 w-full rounded-[10px] border border-line-strong bg-transparent px-3.5 text-[15px] text-ink outline-none placeholder:text-ink-3 focus:border-accent focus:shadow-[0_0_0_3px_var(--accent-soft)] focus-visible:outline-none';
const btn = 'tx press flex items-center justify-center gap-2 rounded-full px-4 text-sm font-medium disabled:opacity-60';
const btnPrimary = `${btn} bg-primary text-on-primary hover:opacity-90`;
const btnQuiet = `${btn} border border-line text-ink hover:border-line-strong`;
const btnDanger = `${btn} border border-danger/30 bg-danger/10 text-danger hover:bg-danger/15`;
const rowBtn = 'tx flex h-8 items-center gap-1.5 rounded-md px-2 text-xs text-ink-2 hover:bg-raised';
const USERNAME = /^[a-zA-Z0-9_]{3,20}$/; // same rule as the Join page and the server

function joined(u: AdminUser) {
  if (u.joinedVia === 'owner') return 'Owner';
  if (u.joinedVia === 'added') return 'Added by you';
  if (u.joinedVia === 'signup') return 'Signed up';
  if (u.joinedVia === 'invite') return u.inviteCode ? `Invite code ${u.inviteCode}` : 'Invite code';
  return '';
}

// Copies the Join page address, for friends who'd rather make their own account.
function JoinLink() {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/signup`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { /* clipboard blocked */ }
  }
  return (
    <button type="button" onClick={copy}
      className="tx inline-flex items-center gap-1 rounded font-medium text-accent-ink underline-offset-4 hover:underline">
      {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? 'Copied' : 'copy the Join link'}
    </button>
  );
}

function ErrorNote({ text }: { text: string }) {
  return (
    <p role="alert" className="flex items-start gap-2 rounded-[10px] border border-danger/30 bg-danger/10 px-3.5 py-2.5 text-sm text-danger">
      <AlertCircle size={16} className="mt-0.5 shrink-0" /> {text}
    </p>
  );
}

// The login to send a friend. One button copies it all, ready to paste into a message.
function LoginCard({ username, password }: { username: string; password: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(
        `MK-1 login\nUsername: ${username}\nPassword: ${password}\nLog in at: ${window.location.origin}/login`,
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { /* clipboard blocked: the text can still be selected by hand */ }
  }
  return (
    <div className="rounded-[10px] border border-line bg-raised px-4 py-3">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-ink-3">Username</dt>
        <dd className="select-all font-mono text-ink">{username}</dd>
        <dt className="text-ink-3">Password</dt>
        <dd className="select-all break-all font-mono text-ink">{password}</dd>
      </dl>
      <button type="button" onClick={copy} className={`${rowBtn} -ml-2 mt-2 hover:text-ink`}>
        {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Copied' : 'Copy login and link'}
      </button>
    </div>
  );
}

function AddPerson({ onAdded }: { onAdded: (u: AdminUser) => void }) {
  const nameId = useId();
  const passId = useId();
  const [name, setName] = useState('');
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [made, setMade] = useState<{ username: string; password: string } | null>(null);

  async function add(e: FormEvent) {
    e.preventDefault();
    const username = name.trim();
    const password = pass.trim();
    if (!USERNAME.test(username)) return setError('Username: use 3 to 20 letters, numbers or _');
    if (password && password.length < 6) return setError('Password: use at least 6 characters, or leave it empty.');
    setError('');
    setBusy(true);
    try {
      const res = await api.adminCreateUser(username, password || undefined);
      onAdded(res.user);
      setMade({ username: res.user.username, password: res.password });
      setName('');
      setPass('');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={`${panel} p-5`} aria-labelledby="add-person">
      <h2 id="add-person" className="font-medium">Add a person</h2>
      <p className="mt-1 text-sm text-ink-3">
        Make an account for a friend and send them the login. Or they can make their own: <JoinLink /> and send it to them.
      </p>
      <form onSubmit={add} noValidate className="mt-4 grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
        <div>
          <label htmlFor={nameId} className="mb-1.5 block text-sm font-medium">Username</label>
          <input id={nameId} value={name} onChange={(e) => setName(e.target.value)} className={field}
            autoComplete="off" spellCheck={false} autoCapitalize="none" placeholder="e.g. arun" />
        </div>
        <div>
          <label htmlFor={passId} className="mb-1.5 block text-sm font-medium">Password</label>
          <input id={passId} value={pass} onChange={(e) => setPass(e.target.value)} className={field}
            autoComplete="off" spellCheck={false} autoCapitalize="none" placeholder="Leave empty for an easy one" />
        </div>
        <button type="submit" disabled={busy} className={`${btnPrimary} h-11`}>
          {busy ? <Loader2 size={16} className="animate-spin" /> : <UserPlus size={16} />} Add person
        </button>
      </form>
      {error && <div className="mt-3"><ErrorNote text={error} /></div>}
      {made && (
        <div className="mt-4">
          <div className="mb-2 flex items-center justify-between gap-3">
            <p className="text-sm text-ink-2">
              <span className="font-medium text-ink">{made.username}</span>'s account is ready. Send them this login:
            </p>
            <button type="button" onClick={() => setMade(null)} aria-label="Hide this login"
              className="tx grid h-8 w-8 shrink-0 place-items-center rounded-lg text-ink-3 hover:bg-raised hover:text-ink"><X size={16} /></button>
          </div>
          <LoginCard username={made.username} password={made.password} />
        </div>
      )}
    </section>
  );
}

function NewPassword({ user, onClose }: { user: AdminUser; onClose: () => void }) {
  const passId = useId();
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');

  async function save(e: FormEvent) {
    e.preventDefault();
    const password = pass.trim();
    if (password && password.length < 6) return setError('Use at least 6 characters, or leave it empty.');
    setError('');
    setBusy(true);
    try {
      setSaved((await api.adminSetPassword(user.id, password || undefined)).password);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (saved) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-ink-2">Done. {user.username} is logged out everywhere. Send them the new login:</p>
        <LoginCard username={user.username} password={saved} />
        <div className="flex justify-end">
          <button type="button" onClick={onClose} autoFocus className={`${btnPrimary} h-10`}>Done</button>
        </div>
      </div>
    );
  }
  return (
    <form onSubmit={save} noValidate className="space-y-4">
      <p className="text-sm text-ink-2">{user.username} will be logged out on every device and will need the new password.</p>
      {error && <ErrorNote text={error} />}
      <div>
        <label htmlFor={passId} className="mb-1.5 block text-sm font-medium">New password</label>
        <input id={passId} data-autofocus value={pass} onChange={(e) => setPass(e.target.value)} className={field}
          autoComplete="off" spellCheck={false} autoCapitalize="none" placeholder="Leave empty for an easy one" />
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className={`${btnQuiet} h-10`}>Cancel</button>
        <button type="submit" disabled={busy} className={`${btnPrimary} h-10`}>
          {busy && <Loader2 size={15} className="animate-spin" />} Change password
        </button>
      </div>
    </form>
  );
}

function DeleteAccount({ user, onClose, onDeleted }: { user: AdminUser; onClose: () => void; onDeleted: (id: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function remove() {
    setError('');
    setBusy(true);
    try {
      await api.adminDeleteUser(user.id);
      onDeleted(user.id);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-2">This deletes {user.username}'s account and all of their chats. It can't be undone.</p>
      <p className="text-sm text-ink-3">Only want to stop them for a while? Turn their account off instead.</p>
      {error && <ErrorNote text={error} />}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} data-autofocus className={`${btnQuiet} h-10`}>Cancel</button>
        <button type="button" onClick={remove} disabled={busy} className={`${btnDanger} h-10`}>
          {busy ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />} Delete account
        </button>
      </div>
    </div>
  );
}

export default function People() {
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [pwFor, setPwFor] = useState<AdminUser | null>(null);
  const [delFor, setDelFor] = useState<AdminUser | null>(null);

  useEffect(() => {
    api.adminListUsers().then(setUsers).catch((e: Error) => setLoadError(e.message));
  }, []);

  const friends = users ? users.filter((u) => u.role !== 'admin').length : 0;

  function added(u: AdminUser) {
    // You stay on top, then newest first
    setUsers((l) => l && [...l.filter((x) => x.role === 'admin'), u, ...l.filter((x) => x.role !== 'admin')]);
  }
  function deleted(id: string) {
    setUsers((l) => l && l.filter((x) => x.id !== id));
    setDelFor(null);
  }
  async function toggle(u: AdminUser) {
    const show = (active: boolean) => setUsers((l) => l && l.map((x) => (x.id === u.id ? { ...x, active } : x)));
    show(!u.active); // update the screen first
    try {
      await api.adminToggleUser(u.id, !u.active);
    } catch {
      show(u.active); // the server said no: put it back
    }
  }

  return (
    <div className="min-h-dvh">
      <SiteHeader />
      <motion.main initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}
        className="mx-auto max-w-[1040px] space-y-6 px-4 pb-20 pt-28 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="display text-[32px] leading-tight">People</h1>
            <p className="mt-1 text-ink-2">Only you can see this page. Add people, change passwords, and turn off or delete accounts.</p>
          </div>
          <AdminNav />
        </div>

        <AddPerson onAdded={added} />

        <section className={`${panel} overflow-hidden`} aria-labelledby="accounts">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 pt-5">
            <h2 id="accounts" className="font-medium">Accounts</h2>
            {users && <p className="text-sm text-ink-3">{users.length} {users.length === 1 ? 'account' : 'accounts'}</p>}
          </div>
          <p className="px-5 pb-3 pt-1 text-sm text-ink-3">
            Passwords are stored scrambled, so nobody can read them, not even you. You can always set a new one.
          </p>
          {loadError && <div className="px-5 pb-4"><ErrorNote text={loadError} /></div>}
          {/* relative: keeps the hidden "Actions" label inside this scroll box, so phones don't get a wider page */}
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="text-ink-3">
                <tr>
                  <th className="px-5 py-2 font-normal">Name</th>
                  <th className="px-3 py-2 font-normal">Joined</th>
                  <th className="px-3 py-2 font-normal">Last sign-in</th>
                  <th className="px-3 py-2 font-normal">Today</th>
                  <th className="px-3 py-2 font-normal">On</th>
                  <th className="px-5 py-2 font-normal"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {users === null && !loadError && (
                  <tr className="border-t border-line"><td colSpan={6} className="px-5 py-6 text-center text-ink-3">Loading…</td></tr>
                )}
                {users?.map((u) => (
                  <tr key={u.id} className="border-t border-line">
                    <td className="px-5 py-3">
                      <span className="font-medium">{u.username}</span>
                      {u.role === 'admin' && <span className="ml-2 rounded-md bg-accent-soft px-1.5 py-0.5 text-xs text-accent-ink">Admin</span>}
                      {!u.active && <span className="ml-2 rounded-md bg-raised px-1.5 py-0.5 text-xs text-ink-3">Off</span>}
                    </td>
                    <td className="px-3 py-3">
                      {u.createdAt && <span className="text-ink-2" title={exact(u.createdAt)}>{day(u.createdAt)}</span>}
                      <span className="block whitespace-nowrap text-xs text-ink-3">{joined(u)}</span>
                    </td>
                    <td className="px-3 py-3 text-ink-2">
                      {u.lastSeen ? <span title={exact(u.lastSeen)}>{when(u.lastSeen)}</span> : <span className="text-ink-3">Never</span>}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-3">
                        <span className="w-12 tabular-nums text-ink-2">{u.usedToday}/{u.dailyLimit}</span>
                        <span className="hidden h-1 w-16 overflow-hidden rounded-full bg-raised sm:block">
                          <span className="block h-full origin-left rounded-full bg-accent" style={{ transform: `scaleX(${Math.min(1, u.usedToday / u.dailyLimit)})` }} />
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <Toggle on={u.active} onChange={() => toggle(u)} disabled={u.role === 'admin'}
                        label={`${u.active ? 'Turn off' : 'Turn on'} ${u.username}'s account`} />
                    </td>
                    <td className="px-5 py-3">
                      {u.role === 'admin' ? (
                        <p className="text-right text-xs text-ink-3">Password is in backend/.env</p>
                      ) : (
                        <div className="flex justify-end gap-1">
                          <button type="button" onClick={() => setPwFor(u)} aria-label={`Change ${u.username}'s password`} className={`${rowBtn} hover:text-ink`}>
                            <KeyRound size={14} /> Password
                          </button>
                          <button type="button" onClick={() => setDelFor(u)} aria-label={`Delete ${u.username}`} className={`${rowBtn} hover:text-danger`}>
                            <Trash2 size={14} /> Delete
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
                {users && friends === 0 && (
                  <tr className="border-t border-line">
                    <td colSpan={6} className="px-5 py-6 text-center text-ink-3">No friends here yet. Add a person above, or send them the Join link.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </motion.main>

      {/* Each dialog's content mounts fresh when it opens, so old typing never carries over */}
      <Dialog open={!!pwFor} onClose={() => setPwFor(null)} title={pwFor ? `New password for ${pwFor.username}` : ''}>
        {pwFor && <NewPassword user={pwFor} onClose={() => setPwFor(null)} />}
      </Dialog>
      <Dialog open={!!delFor} onClose={() => setDelFor(null)} title={delFor ? `Delete ${delFor.username}?` : ''}>
        {delFor && <DeleteAccount user={delFor} onClose={() => setDelFor(null)} onDeleted={deleted} />}
      </Dialog>
    </div>
  );
}
