import {
  CheckCircle2,
  Clock,
  PauseCircle,
  ShieldAlert,
  ShieldCheck,
  XCircle
} from 'lucide-react';

const STATUS_MAP = {
  active: {
    label: 'Active',
    classes:
      'border-ink/25 bg-ink text-ivory dark:border-ivory/25 dark:bg-ivory dark:text-ink',
    icon: CheckCircle2
  },
  verified: {
    label: 'Verified',
    classes:
      'border-success/35 bg-surface-muted text-success',
    icon: ShieldCheck
  },
  pending: {
    label: 'Pending',
    classes:
      'border-coral/40 bg-coral-tint text-coral-ink dark:bg-coral/15 dark:text-coral',
    icon: Clock
  },
  inactive: {
    label: 'Inactive',
    classes:
      'border-border bg-surface-muted text-ink-muted dark:text-ivory/70',
    icon: PauseCircle
  },
  blocked: {
    label: 'Blocked',
    classes:
      'border-danger/45 bg-coral-tint text-danger dark:bg-coral/15 dark:text-coral',
    icon: ShieldAlert
  },
  rejected: {
    label: 'Rejected',
    classes:
      'border-danger/45 bg-coral-tint text-danger dark:bg-coral/15 dark:text-coral',
    icon: XCircle
  },
  published: {
    label: 'Published',
    classes:
      'border-ink/25 bg-surface-muted text-navy',
    icon: CheckCircle2
  },
  withdrawn: {
    label: 'Withdrawn',
    classes:
      'border-border bg-surface-muted text-ink-muted dark:text-ivory/70',
    icon: PauseCircle
  },
  expired: {
    label: 'Expired',
    classes:
      'border-warning/40 bg-coral-tint/70 text-warning dark:bg-coral/10 dark:text-warning',
    icon: Clock
  },
  completed: {
    label: 'Completed',
    classes:
      'border-ink/25 bg-surface-muted text-navy',
    icon: CheckCircle2
  },
  processing: {
    label: 'Processing',
    classes:
      'border-coral bg-coral text-ink font-semibold',
    icon: Clock
  },
  queued: {
    label: 'Queued',
    classes:
      'border-coral/50 bg-coral-tint text-coral-ink dark:bg-coral/15 dark:text-coral',
    icon: Clock
  },
  delivered: {
    label: 'Delivered',
    classes:
      'border-ink/25 bg-ink text-ivory dark:border-ivory/25 dark:bg-ivory dark:text-ink',
    icon: CheckCircle2
  },
  read: {
    label: 'Read',
    classes:
      'border-border bg-surface text-ink-muted dark:text-ivory/75',
    icon: CheckCircle2
  },
  engaged: {
    label: 'Engaged',
    classes:
      'border-coral bg-coral/20 text-coral-ink dark:text-coral',
    icon: ShieldCheck
  },
  pending_approval: {
    label: 'Pending Approval',
    classes:
      'border-coral/50 bg-coral-tint text-coral-ink dark:bg-coral/15 dark:text-coral',
    icon: Clock
  },
  skipped_irrelevant: {
    label: 'Skipped (Irrelevant)',
    classes:
      'border-border bg-surface-muted text-ink-muted dark:text-ivory/70',
    icon: PauseCircle
  },
  failed_safety: {
    label: 'Safety Rejected',
    classes:
      'border-danger/50 bg-coral-tint text-danger dark:bg-coral/20 dark:text-coral',
    icon: ShieldAlert
  },
  failed: {
    label: 'Failed',
    classes:
      'border-danger/50 bg-coral-tint text-danger dark:bg-coral/20 dark:text-coral',
    icon: XCircle
  }
};

/**
 * Editorial architectural tag combining icon, crisp border, and explicit uppercase text label.
 */
export function StatusBadge({ status, prefix = '' }) {
  const normalized = String(status || '').toLowerCase();
  const entry = STATUS_MAP[normalized] || {
    label: status || 'Unknown',
    classes: 'border-border bg-surface-muted text-ink-muted dark:text-ivory/75',
    icon: Clock
  };
  const Icon = entry.icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-sm border px-2 py-0.5 font-mono text-[11px] font-medium uppercase tracking-wider ${entry.classes}`}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{prefix ? `${prefix}: ${entry.label}` : entry.label}</span>
    </span>
  );
}
