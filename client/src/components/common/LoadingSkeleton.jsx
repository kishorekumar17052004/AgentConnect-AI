/**
 * Monochrome loading skeleton rows matching Soft Ivory / Light Grey palette.
 */
export function LoadingSkeleton({ rows = 3, className = '' }) {
  return (
    <div
      role="status"
      aria-label="Loading content"
      className={`space-y-3 rounded-xl border border-border bg-white p-5 ${className}`}
    >
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="space-y-2">
          <div className="h-3.5 w-1/3 rounded bg-light-grey" />
          <div className="h-3 w-full rounded bg-soft-ivory" />
        </div>
      ))}
    </div>
  );
}
