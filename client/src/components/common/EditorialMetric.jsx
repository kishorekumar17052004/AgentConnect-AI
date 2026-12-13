/**
 * Minimalist stat card displaying large clean numerals and restrained neutral borders.
 */
export function EditorialMetric({
  label,
  value,
  meta = null,
  icon: Icon = null,
  action = null,
  className = ''
}) {
  return (
    <div
      className={`rounded-xl border border-border bg-white p-5 transition-colors hover:border-ink/30 ${className}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-ink-secondary">{label}</span>
        {Icon && <Icon className="h-4 w-4 text-ink-muted" aria-hidden="true" />}
      </div>
      <p className="mt-3 text-3xl font-medium tracking-tight tabular-nums text-ink">{value}</p>
      {(meta || action) && (
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-2.5 text-xs text-ink-secondary">
          <span>{meta}</span>
          {action}
        </div>
      )}
    </div>
  );
}
