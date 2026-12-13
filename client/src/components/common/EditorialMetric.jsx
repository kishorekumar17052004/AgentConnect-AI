/**
 * Oversized Swiss editorial metric block pairing a monospace index label
 * with high-impact tabular numerals and a hairline structural divider.
 */
export function EditorialMetric({
  label,
  value,
  meta = null,
  indexCode = null,
  accent = false,
  className = ''
}) {
  return (
    <div
      className={`border-t-2 ${
        accent ? 'border-t-coral' : 'border-t-border-strong/80'
      } bg-surface/65 px-4 py-4 transition-colors hover:bg-surface ${className}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-ink-muted dark:text-ivory/70">
          {label}
        </span>
        {indexCode && (
          <span className="font-mono text-[10px] uppercase tracking-widest text-coral-ink dark:text-coral">
            {indexCode}
          </span>
        )}
      </div>
      <p className="mt-3 font-display text-3xl font-semibold tracking-tight tabular-nums text-navy sm:text-4xl">
        {value}
      </p>
      {meta && (
        <div className="mt-2 border-t border-border pt-2 font-mono text-[11px] text-ink-muted dark:text-ivory/70">
          {meta}
        </div>
      )}
    </div>
  );
}
