// MK-1's mark: a flat disc cut by a thin horizon line. One colour, no gloss, no glow.

/** The mark alone. It takes the current text colour. */
export function Mark({ size = 20, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path d="M3.087 13.25A9 9 0 1 1 20.913 13.25Z" fill="currentColor" />
      <path d="M3.607 15.25A9 9 0 0 0 20.393 15.25Z" fill="currentColor" />
    </svg>
  );
}

/** Mark + wordmark, used in headers and the sidebar. */
export function Logo({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap ${className}`}>
      <Mark size={22} className="text-accent" />
      <span className="font-display text-[17px] font-semibold tracking-[-0.01em] text-ink">MK-1</span>
    </span>
  );
}

/** A person's avatar: the first letter of their name. */
export function UserAvatar({ name, size = 28 }: { name: string; size?: number }) {
  return (
    <span
      className="grid shrink-0 place-items-center rounded-full bg-raised font-medium text-ink-2"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.44) }}
      aria-hidden="true"
    >
      {name[0]?.toUpperCase() ?? '?'}
    </span>
  );
}

/** MK-1's avatar next to its answers. */
export function AiAvatar({ size = 28 }: { size?: number }) {
  return (
    <span
      className="grid shrink-0 place-items-center rounded-full border border-line bg-surface text-accent"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <Mark size={Math.round(size * 0.56)} />
    </span>
  );
}
