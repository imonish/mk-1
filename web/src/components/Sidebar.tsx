// Chat history panel: New chat, chats grouped by Today / Yesterday / Older
// (rename and delete on hover), and you at the bottom with your messages left.
// The Chat page decides where it sits (beside the chat on desktop, a drawer on phones).
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Info, PanelLeftClose, Pencil, Plus, Settings, Shield, Trash2, X } from 'lucide-react';
import type { ChatSummary, Usage, User } from '../api';
import { Logo } from './Logo';

interface Props {
  chats: ChatSummary[];
  activeId?: string;
  user: User;
  usage: Usage | null;
  mobile: boolean;
  onClose: () => void;
  onNew: () => void;
  onSelect: (id: string) => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
  onSettings: () => void;
}

function group(chats: ChatSummary[]) {
  const startOfToday = new Date().setHours(0, 0, 0, 0);
  const g: Record<string, ChatSummary[]> = { Today: [], Yesterday: [], Older: [] };
  for (const c of chats) {
    if (c.updatedAt >= startOfToday) g.Today.push(c);
    else if (c.updatedAt >= startOfToday - 86_400_000) g.Yesterday.push(c);
    else g.Older.push(c);
  }
  return Object.entries(g).filter(([, v]) => v.length);
}

const smallBtn = 'tx grid h-7 w-7 place-items-center rounded-md text-ink-3 hover:bg-surface hover:text-ink';

function Row({ chat, active, onSelect, onRename, onDelete }: {
  chat: ChatSummary; active: boolean; onSelect: () => void; onRename: (t: string) => void; onDelete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(chat.title);
  const [confirm, setConfirm] = useState(false);

  const commit = () => {
    setEditing(false);
    if (title.trim() && title !== chat.title) onRename(title.trim());
    else setTitle(chat.title);
  };

  if (editing) {
    return (
      <li>
        <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} onBlur={commit} aria-label="Chat title"
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit();
            if (e.key === 'Escape') { setEditing(false); setTitle(chat.title); }
          }}
          className="h-9 w-full rounded-lg border border-accent/60 bg-surface px-2.5 text-sm text-ink outline-none focus-visible:shadow-[0_0_0_3px_var(--accent-soft)]" />
      </li>
    );
  }

  return (
    <li className={`group relative rounded-lg ${active ? 'bg-raised shadow-[inset_0_0_0_1px_var(--line)]' : 'hover:bg-raised/70'} tx`}>
      <button type="button" onClick={onSelect} aria-current={active ? 'page' : undefined}
        className={`block h-9 w-full truncate rounded-lg px-2.5 text-left text-sm ${active ? 'text-ink' : 'text-ink-2'} ${confirm ? 'pr-24' : 'pr-16'}`}>
        {chat.title}
      </button>
      <div className={`absolute inset-y-0 right-1 flex items-center gap-0.5 ${confirm ? '' : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 max-md:opacity-100'} tx`}>
        {confirm ? (
          <>
            <span className="mr-1 text-xs text-danger">Delete?</span>
            <button type="button" aria-label="Yes, delete this chat" onClick={onDelete} className={`${smallBtn} hover:text-danger`}><Check size={14} /></button>
            <button type="button" aria-label="Keep this chat" onClick={() => setConfirm(false)} className={smallBtn}><X size={14} /></button>
          </>
        ) : (
          <>
            <button type="button" aria-label="Rename chat" onClick={() => setEditing(true)} className={smallBtn}><Pencil size={14} /></button>
            <button type="button" aria-label="Delete chat" onClick={() => setConfirm(true)} className={`${smallBtn} hover:text-danger`}><Trash2 size={14} /></button>
          </>
        )}
      </div>
    </li>
  );
}

export default function Sidebar(p: Props) {
  const groups = useMemo(() => group(p.chats), [p.chats]);
  const left = p.usage ? Math.max(0, p.usage.limit - p.usage.used) : null;
  const navRow = 'tx flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm text-ink-2 hover:bg-raised/70 hover:text-ink';

  return (
    <aside aria-label="Chat history" className="panel flex h-full w-[272px] flex-col border-r border-line">
      <div className="flex h-14 shrink-0 items-center justify-between pl-4 pr-2">
        <Link to="/" aria-label="MK-1, home" className="rounded-md"><Logo /></Link>
        <button type="button" onClick={p.onClose} aria-label="Close sidebar"
          className="tx grid h-9 w-9 place-items-center rounded-lg text-ink-3 hover:bg-raised hover:text-ink">
          {p.mobile ? <X size={18} /> : <PanelLeftClose size={18} strokeWidth={1.75} />}
        </button>
      </div>

      <div className="px-3">
        <button type="button" onClick={p.onNew}
          className="tx press flex h-10 w-full items-center justify-center gap-2 rounded-[10px] bg-accent-soft text-sm font-medium text-accent-ink hover:brightness-[0.98]">
          <Plus size={16} strokeWidth={2} /> New chat
        </button>
      </div>

      <nav aria-label="Chats" className="mt-4 flex-1 overflow-y-auto px-3 pb-3">
        {groups.length === 0 && <p className="px-2.5 pt-1 text-sm text-ink-3">No chats yet</p>}
        {groups.map(([label, list]) => (
          <section key={label} className="mb-5">
            <h3 className="px-2.5 pb-1.5 text-xs text-ink-3">{label}</h3>
            <ul className="space-y-0.5">
              {list.map((c) => (
                <Row key={c.id} chat={c} active={c.id === p.activeId} onSelect={() => p.onSelect(c.id)}
                  onRename={(t) => p.onRename(c.id, t)} onDelete={() => p.onDelete(c.id)} />
              ))}
            </ul>
          </section>
        ))}
      </nav>

      <div className="space-y-0.5 border-t border-line p-3">
        <Link to="/about" className={navRow}><Info size={16} strokeWidth={1.75} className="text-ink-3" /> About MK-1</Link>
        {p.user.role === 'admin' && (
          <Link to="/admin" className={navRow}><Shield size={16} strokeWidth={1.75} className="text-ink-3" /> Admin</Link>
        )}
        <div className="flex items-center gap-3 px-1.5 pt-2">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-raised text-[13px] font-medium text-ink-2" aria-hidden="true">
            {p.user.username[0]?.toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-ink">{p.user.username}</p>
            <p className="text-xs tabular-nums text-ink-3">{left ?? '–'} messages left</p>
          </div>
          <button type="button" onClick={p.onSettings} aria-label="Open settings"
            className="tx grid h-9 w-9 place-items-center rounded-lg text-ink-3 hover:bg-raised hover:text-ink">
            <Settings size={17} strokeWidth={1.75} />
          </button>
        </div>
      </div>
    </aside>
  );
}
