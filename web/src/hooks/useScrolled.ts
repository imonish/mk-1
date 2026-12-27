import { useEffect, useState } from 'react';

/** True once the page has scrolled past `offset` pixels. Used to turn the header into a floating pill. */
export function useScrolled(offset = 8) {
  const [scrolled, setScrolled] = useState(() => window.scrollY > offset);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > offset);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, [offset]);
  return scrolled;
}
