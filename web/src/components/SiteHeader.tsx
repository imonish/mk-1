// Header for the public pages and About/Admin.
// At the top it sits flat across the page; once you scroll it gathers into a floating
// glass pill (the effect from the recording). The morph uses transforms, never width.
import { Link, NavLink } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useAuth } from '../hooks/useAuth';
import { useScrolled } from '../hooks/useScrolled';
import { useRevealed } from '../intro';
import { Logo } from './Logo';
import ThemeSwitch from './ThemeSwitch';

const ease = [0.22, 1, 0.36, 1] as const;

export default function SiteHeader() {
  const { user } = useAuth();
  const scrolled = useScrolled(8);
  const shown = useRevealed();

  const link = ({ isActive }: { isActive: boolean }) =>
    `tx rounded-full px-2.5 py-1.5 text-sm sm:px-3 ${isActive ? 'text-ink' : 'text-ink-2 hover:text-ink'}`;
  // On phones only Chat shows here; About and Admin are also in the chat sidebar
  const wide = (cls: (a: { isActive: boolean }) => string) => (a: { isActive: boolean }) => `${cls(a)} max-sm:hidden`;

  return (
    // Hidden during the opening flight, then fades in with the page
    <header className="fixed inset-x-0 top-0 z-30 px-3 pt-3"
      style={{ opacity: shown ? 1 : 0, transition: 'opacity 0.8s var(--ease-out)' }}>
      <motion.div
        layout
        transition={{ duration: 0.45, ease }}
        style={{ borderRadius: 999 }}
        className={`relative mx-auto flex h-14 items-center justify-between gap-3 ${scrolled ? 'max-w-[880px] pl-5 pr-2' : 'max-w-[1200px] px-3'}`}
      >
        {/* the pill itself fades in behind the content */}
        <motion.span
          layout
          aria-hidden="true"
          style={{ borderRadius: 999 }}
          className="glass absolute inset-0 shadow-[var(--shadow-md)]"
          initial={false}
          animate={{ opacity: scrolled ? 1 : 0 }}
          transition={{ duration: 0.3, ease }}
        />
        <motion.div layout="position" className="relative">
          <Link to="/" aria-label="MK-1, home" className="block rounded-md"><Logo /></Link>
        </motion.div>
        <motion.nav layout="position" aria-label="Main" className="relative flex items-center gap-1">
          {user ? (
            <>
              <NavLink to="/chat" className={link}>Chat</NavLink>
              <NavLink to="/about" className={wide(link)}>About</NavLink>
              {user.role === 'admin' && <NavLink to="/admin" className={wide(link)}>Admin</NavLink>}
            </>
          ) : (
            <>
              <NavLink to="/login" className={link}>Log in</NavLink>
              <Link to="/signup" className="tx press mr-1 rounded-full bg-primary px-3.5 py-1.5 text-sm font-medium text-on-primary hover:opacity-90">
                Join
              </Link>
            </>
          )}
          <ThemeSwitch className="ml-1" />
        </motion.nav>
      </motion.div>
    </header>
  );
}
