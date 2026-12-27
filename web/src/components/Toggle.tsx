// An on/off switch (Settings → Reduce motion, Admin → enable a user).
export default function Toggle({ on, onChange, label, disabled }: {
  on: boolean;
  onChange: (v: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={`tx relative inline-flex h-6 w-10 shrink-0 items-center rounded-full disabled:opacity-40 ${on ? 'bg-accent' : 'bg-line-strong'}`}
    >
      <span className={`tx absolute left-0.5 h-5 w-5 rounded-full bg-on-accent shadow-[var(--shadow-sm)] ${on ? 'translate-x-4' : 'translate-x-0'}`} />
    </button>
  );
}
