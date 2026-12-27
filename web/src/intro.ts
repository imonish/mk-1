// The opening: when the site first opens on a public page, the camera glides forward
// out of a cloud (drawn by the sky shader), and the page's text appears as the sky clears.
// This tiny store keeps the sky and the page in step.
import { useSyncExternalStore } from 'react';

export const FLIGHT_MS = 2600; // how long the flight takes
const REVEAL_AT = 0.5; // text starts to appear halfway through

type Phase = 'waiting' | 'flying' | 'revealed';
let phase: Phase = 'waiting';
const listeners = new Set<() => void>();

function set(next: Phase) {
  if (phase === 'revealed' || phase === next) return;
  phase = next;
  listeners.forEach((l) => l());
}

export const intro = {
  /** The sky has drawn its first frame: start flying. */
  start() {
    if (phase !== 'waiting') return;
    set('flying');
    setTimeout(() => set('revealed'), FLIGHT_MS * REVEAL_AT);
  },
  /** No flight this time (reduced motion, no WebGL, or the site opened on an app page). */
  skip() {
    set('revealed');
  },
};

// Never hold the page back: if the sky is slow to load, show the text anyway.
setTimeout(() => intro.skip(), 3200);

/** True once the page's text may appear. */
export function useRevealed() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => phase === 'revealed',
  );
}
