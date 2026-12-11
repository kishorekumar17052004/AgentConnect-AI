import { AlertCircle, CheckCircle2, Info, Loader2 } from 'lucide-react';

const VARIANT_STYLES = {
  loading: {
    container: 'border-border bg-surface text-navy',
    icon: Loader2,
    iconClass: 'animate-spin text-primary'
  },
  success: {
    container: 'border-success/30 bg-emerald-50 text-success',
    icon: CheckCircle2,
    iconClass: 'text-success'
  },
  error: {
    container: 'border-danger/30 bg-red-50 text-danger',
    icon: AlertCircle,
    iconClass: 'text-danger'
  },
  info: {
    container: 'border-border bg-slate-50 text-navy',
    icon: Info,
    iconClass: 'text-primary'
  }
};

/**
 * Reusable accessible status/feedback banner for loading, empty, error, and success states.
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
        <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${style.iconClass}`} aria-hidden="true" />
        <div>
          {title && <p className="text-sm font-semibold">{title}</p>}
          {message && <p className="text-sm opacity-90">{message}</p>}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
