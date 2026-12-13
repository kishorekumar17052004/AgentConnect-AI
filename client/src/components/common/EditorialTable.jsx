/**
 * Minimalist monochrome data table with crisp light-grey hover states and empty fallback.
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
      <div className="rounded-xl border border-border bg-white px-4 py-10 text-center text-xs font-medium text-ink-muted">
        {emptyMessage}
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-white">
      <table className="min-w-full border-collapse text-left">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr className="border-b border-border bg-light-grey">
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                className={`px-4 py-3 text-[11px] font-medium uppercase tracking-wider text-ink-secondary ${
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
                  ? 'cursor-pointer transition-colors hover:bg-light-grey'
                  : 'transition-colors hover:bg-light-grey/70'
              }
            >
              {columns.map((col) => (
                <td
                  key={col.key}
                  className={`px-4 py-3.5 align-top text-sm text-ink ${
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
