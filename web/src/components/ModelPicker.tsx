// The model button in the chat box. Opens a small menu above it (below when there's more
// room there) listing each model with a line about what it's good at.
import { Fragment, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronDown, Clapperboard, Code, Cpu, Image as ImageIcon, Languages } from 'lucide-react';
import type { ModelInfo } from '../api';
import { useMenuRoom } from '../hooks/useMenuRoom';

const modelIcon = (m: ModelInfo) =>
  m.kind === 'image' ? ImageIcon : m.kind === 'video' ? Clapperboard : m.kind === 'translate' ? Languages
    : m.id === 'coding' ? Code : Cpu;
const makes = (m?: ModelInfo) => m?.kind === 'image' || m?.kind === 'video';

interface Props {
  models: ModelInfo[];
  value: ModelInfo;
  onChange: (id: string) => void;
}

export default function ModelPicker({ models, value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const room = useMenuRoom(open, button, menu, 480);
  const Icon = modelIcon(value);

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

  // When the menu opens, start on the current model
  useEffect(() => {
    if (open) wrap.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
  }, [open]);

  // Up/Down move between the choices
  const onMenuKey = (e: ReactKeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = [...(wrap.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]:not(:disabled)') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    items[(at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
  };

  const pick = (id: string) => {
    onChange(id);
    setOpen(false);
    button.current?.focus();
  };

  return (
    <div ref={wrap} className="relative min-w-0">
      <button ref={button} type="button" onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu" aria-expanded={open} aria-label={`Model: ${value.name}. Change model`}
        className="tx flex h-8 min-w-0 items-center gap-1.5 rounded-lg px-2 text-xs text-ink-3 hover:bg-raised hover:text-ink">
        <Icon size={14} strokeWidth={1.75} className="shrink-0" /> <span className="truncate">{value.name}</span>
        <ChevronDown size={13} strokeWidth={1.75} className={`tx shrink-0 ${open ? 'rotate-180' : ''}`} />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div ref={menu} role="menu" aria-label="Choose a model" onKeyDown={onMenuKey}
            initial={{ opacity: 0, y: room.up ? 6 : -6, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: room.up ? 6 : -6, scale: 0.98 }} transition={{ duration: 0.15 }}
            style={{ maxHeight: room.maxHeight, left: room.left }}
            className={`absolute left-0 z-30 w-[min(300px,calc(100vw-3rem))] overflow-y-auto overscroll-contain rounded-2xl border border-line bg-surface p-1.5 text-left shadow-[var(--shadow-md)] ${room.up ? 'bottom-full mb-2 origin-bottom-left' : 'top-full mt-2 origin-top-left'}`}>
            {models.map((m, i) => {
              const ItemIcon = modelIcon(m);
              const selected = m.id === value.id;
              // A line between the models that answer and the ones that make pictures and videos
              const firstMaker = makes(m) && i > 0 && !makes(models[i - 1]);
              return (
                <Fragment key={m.id}>
                  {firstMaker && <div role="separator" className="mx-3 my-1 border-t border-line" />}
                  <button type="button" role="menuitemradio" aria-checked={selected} disabled={!m.ready}
                    onClick={() => pick(m.id)}
                    className="tx flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left outline-none hover:bg-raised focus-visible:bg-raised disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent">
                    <ItemIcon size={16} strokeWidth={1.75} className="mt-0.5 shrink-0 text-ink-3" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-ink">{m.name}</span>
                      <span className="mt-0.5 block text-xs leading-snug text-ink-3">
                        {m.ready ? m.description : 'Not available right now'}
                      </span>
                    </span>
                    {selected && <Check size={16} strokeWidth={2} className="mt-0.5 shrink-0 text-accent" />}
                  </button>
                </Fragment>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
