/**
 * Reusable Swiss architectural thin-border data table with accessible headers and empty state.
 */
export function EditorialTable({
  caption = null,
  columns = [],
  rows = [],
  rowKey = (row, idx) => row.id || row._id || idx,
  emptyMessage = 'No records available.',
  onRowClick = null
}) {
  if (!rows || rows.length === 0) {
    return (
      <div className="rounded-sm border border-border bg-surface px-4 py-8 text-center font-mono text-xs uppercase tracking-wider text-ink-muted dark:text-ivory/70">
        {emptyMessage}
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-sm border border-border bg-surface">
      <table className="min-w-full border-collapse text-left">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr className="border-b border-border-strong/20 bg-surface-muted/70">
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                className={`px-4 py-2.5 font-mono text-[11px] font-medium uppercase tracking-wider text-ink-muted dark:text-ivory/75 ${
                  col.align === 'right' ? 'text-right' : 'text-left'
                }`}
              >
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((row, idx) => (
            <tr
              key={rowKey(row, idx)}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={
                onRowClick
                  ? 'cursor-pointer transition-colors hover:bg-surface-muted/60'
                  : 'transition-colors hover:bg-surface-muted/40'
              }
            >
              {columns.map((col) => (
                <td
                  key={col.key}
                  className={`px-4 py-3 align-top text-sm text-navy ${
                    col.align === 'right' ? 'text-right' : 'text-left'
                  }`}
                >
                  {col.render ? col.render(row, idx) : row[col.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
