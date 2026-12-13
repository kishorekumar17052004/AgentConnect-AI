import { Fragment } from 'react';
import { Link } from 'react-router-dom';

/**
 * Consistent editorial page header anchored to Forest Ink and Signal Coral tokens.
 */
export function PageHeader({
  title,
  subtitle,
  actions = null,
  sectionCode = null,
  breadcrumbs = []
}) {
  return (
    <header className="mb-8 border-b border-forest/20 pb-5">
      {(breadcrumbs.length > 0 || sectionCode) && (
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          {breadcrumbs.length > 0 ? (
            <nav aria-label="Breadcrumb" className="font-mono text-[11px] uppercase tracking-widest text-forest-muted">
              <ol className="flex flex-wrap items-center gap-1.5">
                {breadcrumbs.map((crumb, idx) => (
                  <Fragment key={`${crumb.label}-${idx}`}>
                    {idx > 0 && <li aria-hidden="true">/</li>}
                    <li>
                      {crumb.to ? (
                        <Link
                          to={crumb.to}
                          className="underline-offset-4 transition-colors hover:text-forest hover:underline"
                        >
                          {crumb.label}
                        </Link>
                      ) : (
                        <span className="font-semibold text-forest">{crumb.label}</span>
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
            <span className="inline-flex items-center gap-2 rounded-sm bg-forest px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-ivory">
              <span className="inline-block h-1.5 w-1.5 bg-coral" aria-hidden="true" />
              {sectionCode}
            </span>
          )}
        </div>
      )}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-forest sm:text-3xl">
            {title}
          </h1>
          {subtitle && (
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-forest-muted">
              {subtitle}
            </p>
          )}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  );
}
