import { AlertCircle, CheckCircle2, Info, Loader2 } from 'lucide-react';

const VARIANT_STYLES = {
  loading: {
    container: 'border-border border-l-coral bg-surface text-navy',
    icon: Loader2,
    iconClass: 'animate-spin text-coral-ink dark:text-coral'
  },
  success: {
    container: 'border-success/35 border-l-ink dark:border-l-ivory bg-surface text-navy',
    icon: CheckCircle2,
    iconClass: 'text-success'
  },
  error: {
    container: 'border-danger/45 border-l-coral bg-coral-tint/60 text-danger dark:bg-coral/10 dark:text-coral',
    icon: AlertCircle,
    iconClass: 'text-danger dark:text-coral'
  },
  info: {
    container: 'border-border border-l-ink dark:border-l-coral bg-surface text-navy',
    icon: Info,
    iconClass: 'text-coral-ink dark:text-coral'
  }
};

/**
 * Neural Editorial status/feedback banner for loading, empty, error, and success states.
 */
export function StateBanner({ variant = 'info', title, message, action = null }) {
  const style = VARIANT_STYLES[variant] || VARIANT_STYLES.info;
  const Icon = style.icon;

  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      className={`flex flex-wrap items-center justify-between gap-3 rounded-sm border border-l-4 px-4 py-3 ${style.container}`}
    >
      <div className="flex items-start gap-3">
        <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${style.iconClass}`} aria-hidden="true" />
        <div>
          {title && (
            <p className="font-display text-sm font-semibold tracking-tight">{title}</p>
          )}
          {message && <p className="mt-0.5 text-sm opacity-90">{message}</p>}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
