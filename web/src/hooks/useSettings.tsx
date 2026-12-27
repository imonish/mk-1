// Theme (light/dark) + "Reduce motion" preference, saved in localStorage.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';

export type Theme = 'dark' | 'light';

interface Settings {
  theme: Theme;
  reduceMotion: boolean;
  setReduceMotion: (v: boolean) => void;
  /** Switch theme with a circular reveal that grows from (x, y), the switch itself. */
  setTheme: (next: Theme, origin?: { x: number; y: number }) => void;
}

const Ctx = createContext<Settings | null>(null);

const systemReduces = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(() => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'));
  const [reduceMotion, setReduce] = useState<boolean>(() => {
    const saved = localStorage.getItem('mk1.reduceMotion');
    return saved === null ? systemReduces() : saved === '1';
  });

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('mk1.theme', theme);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#0a0a0b' : '#f5f6f9');
  }, [theme]);

  useEffect(() => {
    document.documentElement.classList.toggle('reduce-motion', reduceMotion);
    localStorage.setItem('mk1.reduceMotion', reduceMotion ? '1' : '0');
  }, [reduceMotion]);

  const setTheme = useCallback(
    (next: Theme, origin?: { x: number; y: number }) => {
      if (next === theme) return;
      const apply = () => {
        document.documentElement.dataset.theme = next;
        flushSync(() => setThemeState(next)); // paint the new theme before the browser takes its snapshot
      };
      // The View Transitions API gives the circular reveal. Browsers without it just switch.
      const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } };
      if (!doc.startViewTransition || reduceMotion) return apply();
      const x = origin?.x ?? window.innerWidth - 40;
      const y = origin?.y ?? 32;
      const r = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
      const t = doc.startViewTransition(apply);
      t.ready
        .then(() =>
          document.documentElement.animate(
            { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
            { duration: 650, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', pseudoElement: '::view-transition-new(root)' },
          ),
        )
        .catch(() => undefined);
    },
    [theme, reduceMotion],
  );

  const value = useMemo(() => ({ theme, reduceMotion, setReduceMotion: setReduce, setTheme }), [theme, reduceMotion, setTheme]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSettings() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSettings must be used inside SettingsProvider');
  return v;
}
