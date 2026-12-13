import { AlertCircle, CheckCircle2, Info, Loader2 } from 'lucide-react';

const VARIANT_STYLES = {
  loading: {
    container: 'border-border bg-white text-ink',
    icon: Loader2,
    iconClass: 'animate-spin text-ink-secondary'
  },
  success: {
    container: 'border-border bg-soft-ivory text-ink',
    icon: CheckCircle2,
    iconClass: 'text-ink'
  },
  error: {
    container: 'border-ink border-l-4 bg-light-grey text-ink',
    icon: AlertCircle,
    iconClass: 'text-ink'
  },
  info: {
    container: 'border-border bg-light-grey/70 text-ink',
    icon: Info,
    iconClass: 'text-ink-secondary'
  }
};

/**
 * Neutral minimalist status banner for loading, empty, error, and success states.
 */
export function StateBanner({ variant = 'info', title, message, action = null }) {
  const style = VARIANT_STYLES[variant] || VARIANT_STYLES.info;
  const Icon = style.icon;

  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 ${style.container}`}
    >
      <div className="flex items-start gap-3">
        <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${style.iconClass}`} aria-hidden="true" />
        <div>
          {title && <p className="text-sm font-semibold text-ink">{title}</p>}
          {message && <p className="mt-0.5 text-[13px] text-ink-secondary">{message}</p>}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
