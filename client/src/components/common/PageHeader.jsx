import { Fragment } from 'react';
import { Link } from 'react-router-dom';

/**
 * Minimalist Editorial SaaS page header (30–36px medium/semibold General Sans heading, thin hairline rule).
 */
export function PageHeader({
  title,
  subtitle,
  actions = null,
  sectionCode = null,
  breadcrumbs = []
}) {
  return (
    <header className="mb-7 border-b border-border pb-5">
      {(breadcrumbs.length > 0 || sectionCode) && (
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          {breadcrumbs.length > 0 ? (
            <nav aria-label="Breadcrumb" className="text-xs text-ink-muted">
              <ol className="flex flex-wrap items-center gap-1.5">
                {breadcrumbs.map((crumb, idx) => (
                  <Fragment key={`${crumb.label}-${idx}`}>
                    {idx > 0 && <li aria-hidden="true">/</li>}
                    <li>
                      {crumb.to ? (
                        <Link
                          to={crumb.to}
                          className="transition-colors hover:text-ink hover:underline"
                        >
                          {crumb.label}
                        </Link>
                      ) : (
                        <span className="font-medium text-ink">{crumb.label}</span>
                      )}
                    </li>
                  </Fragment>
                ))}
              </ol>
            </nav>
          ) : (
            <span />
          )}

          {sectionCode && (
            <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
              {sectionCode}
            </span>
          )}
        </div>
      )}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[30px] font-semibold leading-tight tracking-tight text-ink sm:text-[34px]">
            {title}
          </h1>
          {subtitle && (
            <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-ink-secondary">
              {subtitle}
            </p>
          )}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  );
}
