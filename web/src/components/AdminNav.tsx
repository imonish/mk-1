// Tabs at the top of the admin pages: Overview (/admin) and People (/admin/people).
import { NavLink } from 'react-router-dom';

const tab = ({ isActive }: { isActive: boolean }) =>
  `tx rounded-full px-4 py-1.5 text-sm ${isActive ? 'bg-surface font-medium text-ink shadow-[var(--shadow-sm)]' : 'text-ink-2 hover:text-ink'}`;

export default function AdminNav() {
  return (
    <nav aria-label="Admin pages" className="inline-flex gap-1 rounded-full border border-line bg-raised p-1">
      <NavLink to="/admin" end className={tab}>Overview</NavLink>
      <NavLink to="/admin/people" className={tab}>People</NavLink>
    </nav>
  );
}
