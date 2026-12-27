// Small helpers shared by the two admin pages: Overview (/admin) and People (/admin/people).

// "Just now", "12 min ago", "3 h ago", then the date
export function when(at: number) {
  const s = (Date.now() - at) / 1000;
  if (s < 60) return 'Just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(at).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export const exact = (at: number) => new Date(at).toLocaleString();

// "9 Dec 2026"
export const day = (at: number) => new Date(at).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });

export const panel = 'rounded-2xl border border-line bg-surface shadow-[var(--shadow-sm)]';
