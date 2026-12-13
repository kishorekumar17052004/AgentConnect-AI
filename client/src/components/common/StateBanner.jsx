import { AlertCircle, CheckCircle2, Info, Loader2 } from 'lucide-react';

const VARIANT_STYLES = {
  loading: {
    container: 'border-ivory-border border-l-coral bg-ivory-surface text-forest',
    icon: Loader2,
    iconClass: 'animate-spin text-coral'
  },
  success: {
    container: 'border-forest/30 border-l-forest bg-ivory-surface text-forest',
    icon: CheckCircle2,
    iconClass: 'text-forest'
  },
  error: {
    container: 'border-forest border-l-coral bg-coral-tint text-forest',
    icon: AlertCircle,
    iconClass: 'text-forest'
  },
  info: {
    container: 'border-ivory-border border-l-forest bg-ivory-surface text-forest',
    icon: Info,
    iconClass: 'text-forest'
  }
};

/**
 * Reusable three-colour status banner for loading, empty, error, and success states.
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
            <p className="font-display text-sm font-semibold tracking-tight text-forest">{title}</p>
          )}
          {message && <p className="mt-0.5 text-sm text-forest-muted">{message}</p>}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
