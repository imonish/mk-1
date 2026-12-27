// Settings: theme, reduce motion, log out. Esc or a click outside closes it.
import { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { LogOut, X } from 'lucide-react';
import { useSettings } from '../hooks/useSettings';
import ThemeSwitch from './ThemeSwitch';
import Toggle from './Toggle';

export default function SettingsModal({ open, onClose, onLogout }: { open: boolean; onClose: () => void; onLogout: () => void }) {
  const { reduceMotion, setReduceMotion } = useSettings();
  const closeBtn = useRef<HTMLButtonElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  // Move focus into the dialog (its close button), give it back when closed, and close on Esc
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    closeBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeRef.current();
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      before?.focus();
    };
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 grid place-items-center bg-[var(--scrim)] p-4"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} onClick={onClose}>
          <motion.div role="dialog" aria-modal="true" aria-labelledby="settings-title"
            onClick={(e) => e.stopPropagation()}
            initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 4 }} transition={{ duration: 0.2 }}
            className="w-full max-w-sm rounded-2xl border border-line bg-surface p-6 shadow-[var(--shadow-md)]">
            <div className="mb-6 flex items-center justify-between">
              <h2 id="settings-title" className="text-base font-semibold">Settings</h2>
              <button ref={closeBtn} type="button" onClick={onClose} aria-label="Close settings"
                className="tx -mr-2 grid h-8 w-8 place-items-center rounded-lg text-ink-3 hover:bg-raised hover:text-ink"><X size={18} /></button>
            </div>
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium">Theme</p>
                  <p className="text-[13px] text-ink-3">Daylight or night sky</p>
                </div>
                <ThemeSwitch />
              </div>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium">Reduce motion</p>
                  <p className="text-[13px] text-ink-3">A still sky and fewer animations</p>
                </div>
                <Toggle on={reduceMotion} onChange={setReduceMotion} label="Reduce motion" />
              </div>
              <div className="border-t border-line pt-5">
                <button type="button" onClick={onLogout}
                  className="tx press flex h-10 w-full items-center justify-center gap-2 rounded-[10px] border border-line bg-raised text-sm text-ink hover:border-line-strong">
                  <LogOut size={16} /> Log out
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
