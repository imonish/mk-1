// Translation's "to French" button in the chat box: the language to translate into.
// Opens a scrolling menu above it (below when there's more room there), like the model
// picker next to it.
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronDown } from 'lucide-react';
import type { Language } from '../api';
import { useMenuRoom } from '../hooks/useMenuRoom';

interface Props {
  languages: Language[];
  value: string; // language code
  onChange: (code: string) => void;
}

export default function LanguagePicker({ languages, value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const room = useMenuRoom(open, button, menu, 340);
  const current = languages.find((l) => l.code === value) ?? languages[0];

  // Close on a click outside, or Esc (focus goes back to the button)
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setOpen(false); button.current?.focus(); }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  // When the menu opens, start on (and scroll to) the current language
  useEffect(() => {
    if (open) wrap.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
  }, [open]);

  // Up/Down move between languages; a letter jumps to the next language starting with it
  const onMenuKey = (e: ReactKeyboardEvent) => {
    const items = [...(wrap.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      items[(at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
    } else if (e.key.length === 1 && /\p{L}/u.test(e.key)) {
      const letter = e.key.toLowerCase();
      const next = [...items.slice(at + 1), ...items.slice(0, at + 1)].find((b) => b.textContent?.trim().toLowerCase().startsWith(letter));
      next?.focus();
    }
  };

  const pick = (code: string) => {
    onChange(code);
    setOpen(false);
    button.current?.focus();
  };

  if (!current) return null;
  return (
    <div ref={wrap} className="relative min-w-0">
      <button ref={button} type="button" onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu" aria-expanded={open} aria-label={`Translate to ${current.name}. Change language`}
        className="tx flex h-8 min-w-0 max-w-[11rem] items-center gap-1 rounded-lg px-2 text-xs text-ink-3 hover:bg-raised hover:text-ink">
        <span className="shrink-0">to</span>
        <span className="truncate font-medium text-ink-2">{current.name}</span>
        <ChevronDown size={13} strokeWidth={1.75} className={`tx shrink-0 ${open ? 'rotate-180' : ''}`} />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div ref={menu} role="menu" aria-label="Translate to" onKeyDown={onMenuKey}
            initial={{ opacity: 0, y: room.up ? 6 : -6, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: room.up ? 6 : -6, scale: 0.98 }} transition={{ duration: 0.15 }}
            style={{ maxHeight: room.maxHeight, left: room.left }}
            className={`absolute left-0 z-30 w-[min(240px,calc(100vw-3rem))] overflow-y-auto overscroll-contain rounded-2xl border border-line bg-surface p-1.5 text-left shadow-[var(--shadow-md)] ${room.up ? 'bottom-full mb-2 origin-bottom-left' : 'top-full mt-2 origin-top-left'}`}>
            <p className="px-3 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-wide text-ink-3">Translate to</p>
            {languages.map((l) => {
              const selected = l.code === current.code;
              return (
                <button key={l.code} type="button" role="menuitemradio" aria-checked={selected} onClick={() => pick(l.code)}
                  className="tx flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm text-ink outline-none hover:bg-raised focus-visible:bg-raised">
                  <span className="min-w-0 flex-1 truncate">{l.name}</span>
                  {selected && <Check size={15} strokeWidth={2} className="shrink-0 text-accent" />}
                </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
