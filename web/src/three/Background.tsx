// Live wallpaper behind every page.
//  • Opening: when the site opens on a public page, the camera glides forward out of a cloud
//    (see intro.ts and the shader). Opened straight onto an app page, the sky just fades in.
//  • Reduce motion (system or Settings) or no WebGL: a still picture of the same sky instead.
//  • Paused while the tab is hidden.
import { lazy, Suspense, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useSettings } from '../hooks/useSettings';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { intro, useRevealed } from '../intro';

const Sky = lazy(() => import('./Sky'));

const hasWebGL = (() => {
  try {
    return !!document.createElement('canvas').getContext('webgl2');
  } catch {
    return false;
  }
})();

const isPublic = (path: string) => path === '/' || path === '/login' || path === '/signup';
// Decided once, when the site first opens
const openedOnPublicPage = isPublic(window.location.pathname);

// Still versions of the two skies, used for reduced motion and as a fallback
const STILL = {
  light:
    'radial-gradient(40% 30% at 4% 62%, rgba(255,255,255,0.9), transparent 70%),' +
    'radial-gradient(55% 45% at 6% 70%, rgba(176,191,218,0.8), transparent 70%),' +
    'radial-gradient(45% 35% at 96% 20%, rgba(176,191,218,0.7), transparent 70%),' +
    'linear-gradient(180deg, #ccdbf1 0%, #e3ebf7 55%, #f5f6f9 100%)',
  dark:
    'radial-gradient(circle at 80% 20%, #eef0f5 0 2.2vh, transparent 2.4vh),' +
    'radial-gradient(30% 30% at 80% 20%, rgba(140,158,191,0.35), transparent 70%),' +
    'linear-gradient(180deg, #1e2b44 0%, #2a3f61 42%, #161a23 85%, #0a0a0b 100%)',
};

export default function Background() {
  const { theme, reduceMotion } = useSettings();
  const mobile = useMediaQuery('(max-width: 767px)');
  const { pathname } = useLocation();
  const [hidden, setHidden] = useState(document.hidden);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const on = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);

  // Full sky on the public pages, a calmer one behind the app screens
  const strength = isPublic(pathname) ? 1 : 0.42;
  const live = hasWebGL && !reduceMotion;
  const [flight] = useState(() => live && openedOnPublicPage);
  const revealed = useRevealed();
  // If the sky loads only after the text has appeared (slow connection), skip the flight and just fade in.
  // Sky reads this once, when it first mounts.
  const fly = flight && !revealed;

  // No flight → let the page show its text straight away
  useEffect(() => {
    if (!flight) intro.skip();
  }, [flight]);

  return (
    <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden="true">
      {live ? (
        <div className="absolute inset-0" style={{ opacity: ready ? 1 : 0, transition: `opacity ${fly ? 0.4 : 1.2}s var(--ease-out)` }}>
          <Suspense fallback={null}>
            <Sky dark={theme === 'dark'} strength={strength} mobile={mobile} paused={hidden} flight={fly}
              onReady={() => { setReady(true); intro.start(); }} />
          </Suspense>
        </div>
      ) : (
        <div className="absolute inset-0" style={{ background: STILL[theme], opacity: strength === 1 ? 1 : 0.55 }} />
      )}
    </div>
  );
}
