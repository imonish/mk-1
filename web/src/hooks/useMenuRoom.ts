// Where a chat-box menu has room to open, and how tall it can be. It opens above its
// button when it fits there (or when there's more room above than below), else below,
// and moves left when lining it up with its button would push it off a phone's screen.
// On the empty chat screen the chat box sits in a scrolling area that cuts off anything
// sticking out of it, so the room is measured inside that area, not the whole window.
import { useLayoutEffect, useState, type RefObject } from 'react';

export interface MenuRoom {
  up: boolean;
  maxHeight: number;
  left: number; // px from its button's left edge (0, or less to move it left)
}

const EDGE = 16; // the 8px gap to the button, plus 8px of air at the edge
const SIDE = 8; // air between the menu and the side of the screen

// The part of the window a menu can show in: inside every scrolling or clipping parent
function visibleBox(el: HTMLElement) {
  const box = { top: 0, bottom: window.innerHeight, left: 0, right: document.documentElement.clientWidth };
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const style = getComputedStyle(p);
    if (style.overflowY !== 'visible' || style.overflowX !== 'visible') {
      const r = p.getBoundingClientRect();
      box.top = Math.max(box.top, r.top);
      box.bottom = Math.min(box.bottom, r.bottom);
      box.left = Math.max(box.left, r.left);
      box.right = Math.min(box.right, r.right);
    }
  }
  return box;
}

export function useMenuRoom(
  open: boolean,
  button: RefObject<HTMLElement | null>,
  menu: RefObject<HTMLElement | null>,
  tallest: number,
): MenuRoom {
  const [room, setRoom] = useState<MenuRoom>({ up: true, maxHeight: tallest, left: 0 });

  // Measured before the menu is painted, and again when the window changes size
  useLayoutEffect(() => {
    if (!open) return;
    const measure = () => {
      const b = button.current;
      if (!b) return;
      const r = b.getBoundingClientRect();
      const box = visibleBox(b);
      const above = r.top - box.top - EDGE;
      const below = box.bottom - r.bottom - EDGE;
      const m = menu.current;
      const wanted = Math.min(tallest, m ? m.scrollHeight + 2 : tallest); // + its border
      const up = above >= wanted || above >= below;
      const maxHeight = Math.max(120, Math.floor(Math.min(wanted, up ? above : below)));
      // Sideways: lined up with the button, unless that runs past the right edge
      const start = (b.parentElement ?? b).getBoundingClientRect().left;
      const width = m?.offsetWidth ?? 0;
      let left = Math.min(0, box.right - SIDE - (start + width));
      left = Math.round(Math.max(left, box.left + SIDE - start));
      setRoom((old) => (old.up === up && old.maxHeight === maxHeight && old.left === left ? old : { up, maxHeight, left }));
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [open, button, menu, tallest]);

  return room;
}
