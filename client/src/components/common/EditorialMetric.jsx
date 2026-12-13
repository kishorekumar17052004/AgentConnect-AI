/**
 * Three-colour KPI metric card featuring Warm Ivory surface, Forest Ink typography, and Signal Coral highlight bar.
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
      className={`border border-ivory-border border-t-2 ${
        accent ? 'border-t-coral' : 'border-t-forest'
      } bg-ivory-surface px-4 py-4 transition-colors hover:bg-ivory ${className}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-forest-muted">
          {label}
        </span>
        {indexCode && (
          <span className="rounded-sm bg-coral-tint px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-widest text-forest">
            {indexCode}
          </span>
        )}
      </div>
      <p className="mt-3 font-display text-3xl font-semibold tracking-tight tabular-nums text-forest sm:text-4xl">
        {value}
      </p>
      {meta && (
        <div className="mt-2 border-t border-ivory-border pt-2 font-mono text-[11px] text-forest-muted">
          {meta}
        </div>
      )}
    </div>
  );
}
