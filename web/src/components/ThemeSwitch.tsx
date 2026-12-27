// Segmented light/dark switch, shaped like the language switch in the recording.
// The raised knob slides between the halves; the page changes with a circular reveal.
import { useId, type KeyboardEvent, type MouseEvent } from 'react';
import { motion } from 'framer-motion';
import { Moon, Sun } from 'lucide-react';
import { useSettings, type Theme } from '../hooks/useSettings';

const OPTIONS: { value: Theme; label: string; Icon: typeof Sun }[] = [
  { value: 'light', label: 'Light theme', Icon: Sun },
  { value: 'dark', label: 'Dark theme', Icon: Moon },
];

export default function ThemeSwitch({ className = '' }: { className?: string }) {
  const { theme, setTheme } = useSettings();
  const id = useId();

  const pick = (value: Theme, el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    setTheme(value, { x: r.left + r.width / 2, y: r.top + r.height / 2 });
  };

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const next: Theme = theme === 'light' ? 'dark' : 'light';
    const btn = e.currentTarget.querySelector<HTMLButtonElement>(`[data-value="${next}"]`);
    if (btn) {
      pick(next, btn);
      btn.focus();
    }
  };

  return (
    <div role="radiogroup" aria-label="Theme" onKeyDown={onKey}
      className={`flex items-center rounded-full bg-line p-0.5 ${className}`}>
      {OPTIONS.map(({ value, label, Icon }) => {
        const on = theme === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={label}
            data-value={value}
            tabIndex={on ? 0 : -1}
            onClick={(e: MouseEvent<HTMLButtonElement>) => pick(value, e.currentTarget)}
            className={`tx relative grid h-7 w-8 place-items-center rounded-full ${on ? 'text-ink' : 'text-ink-3 hover:text-ink-2'}`}
          >
            {on && (
              <motion.span layoutId={`knob${id}`} className="absolute inset-0 rounded-full bg-knob shadow-[var(--shadow-sm)]"
                transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }} />
            )}
            <Icon size={14} strokeWidth={1.75} className="relative" />
          </button>
        );
      })}
    </div>
  );
}
