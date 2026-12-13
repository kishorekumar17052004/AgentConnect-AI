import { Fragment } from 'react';
import { Link } from 'react-router-dom';

/**
 * Editorial page header with uppercase section identifier, optional breadcrumbs,
 * display typography, and architectural bottom hairline rule.
 */
export function PageHeader({
  title,
  subtitle,
  actions = null,
  sectionCode = null,
  breadcrumbs = []
}) {
  return (
    <header className="mb-8 border-b border-border-strong/20 pb-5">
      {(breadcrumbs.length > 0 || sectionCode) && (
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          {breadcrumbs.length > 0 ? (
            <nav aria-label="Breadcrumb" className="font-mono text-[11px] uppercase tracking-widest text-ink-muted dark:text-ivory/70">
              <ol className="flex flex-wrap items-center gap-1.5">
                {breadcrumbs.map((crumb, idx) => (
                  <Fragment key={`${crumb.label}-${idx}`}>
                    {idx > 0 && <li aria-hidden="true">/</li>}
                    <li>
                      {crumb.to ? (
                        <Link
                          to={crumb.to}
                          className="transition-colors hover:text-coral-ink dark:hover:text-coral"
                        >
                          {crumb.label}
                        </Link>
                      ) : (
                        <span className="text-navy">{crumb.label}</span>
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
            <span className="inline-flex items-center gap-2 font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-coral-ink dark:text-coral">
              <span className="inline-block h-1.5 w-1.5 bg-coral" aria-hidden="true" />
              {sectionCode}
            </span>
          )}
        </div>
      )}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-navy sm:text-3xl">
            {title}
          </h1>
          {subtitle && (
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-ink-muted dark:text-ivory/75">
              {subtitle}
            </p>
          )}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  );
}
