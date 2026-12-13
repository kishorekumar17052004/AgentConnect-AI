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
    classes: 'border-ink bg-ink text-white',
    icon: CheckCircle2
  },
  verified: {
    label: 'Verified',
    classes: 'border-ink/25 bg-soft-ivory text-ink font-medium',
    icon: ShieldCheck
  },
  pending: {
    label: 'Pending',
    classes: 'border-ink/25 bg-soft-ivory text-ink',
    icon: Clock
  },
  inactive: {
    label: 'Inactive',
    classes: 'border-border bg-light-grey text-ink-secondary',
    icon: PauseCircle
  },
  blocked: {
    label: 'Blocked',
    classes: 'border-ink border-dashed bg-light-grey text-ink font-medium',
    icon: ShieldAlert
  },
  suspended: {
    label: 'Suspended',
    classes: 'border-ink border-dashed bg-light-grey text-ink font-medium',
    icon: ShieldAlert
  },
  rejected: {
    label: 'Rejected',
    classes: 'border-ink border-dashed bg-light-grey text-ink font-medium',
    icon: XCircle
  },
  published: {
    label: 'Published',
    classes: 'border-border bg-white text-ink',
    icon: CheckCircle2
  },
  withdrawn: {
    label: 'Withdrawn',
    classes: 'border-border border-dashed bg-light-grey text-ink-secondary',
    icon: PauseCircle
  },
  expired: {
    label: 'Expired',
    classes: 'border-border border-dotted bg-light-grey text-ink-secondary',
    icon: Clock
  },
  completed: {
    label: 'Completed',
    classes: 'border-border bg-white text-ink',
    icon: CheckCircle2
  },
  processing: {
    label: 'Processing',
    classes: 'border-ink bg-ink text-white',
    icon: Clock
  },
  queued: {
    label: 'Queued',
    classes: 'border-ink/25 bg-soft-ivory text-ink',
    icon: Clock
  },
  delivered: {
    label: 'Delivered',
    classes: 'border-ink bg-ink text-white',
    icon: CheckCircle2
  },
  read: {
    label: 'Read',
    classes: 'border-border bg-white text-ink-secondary',
    icon: CheckCircle2
  },
  engaged: {
    label: 'Engaged',
    classes: 'border-ink/30 bg-soft-ivory text-ink font-medium',
    icon: ShieldCheck
  },
  pending_approval: {
    label: 'Pending Approval',
    classes: 'border-ink/30 bg-soft-ivory text-ink font-medium',
    icon: Clock
  },
  skipped_irrelevant: {
    label: 'Skipped (Irrelevant)',
    classes: 'border-border bg-light-grey text-ink-secondary',
    icon: PauseCircle
  },
  failed_safety: {
    label: 'Safety Rejected',
    classes: 'border-ink border-dashed bg-light-grey text-ink font-medium',
    icon: ShieldAlert
  },
  failed: {
    label: 'Failed',
    classes: 'border-ink border-dashed bg-light-grey text-ink font-medium',
    icon: XCircle
  }
};

/**
 * Monochrome minimalist status badge using neutral contrast, crisp icons, and border styles.
 */
export function StatusBadge({ status, prefix = '' }) {
  const normalized = String(status || '').toLowerCase();
  const entry = STATUS_MAP[normalized] || {
    label: status || 'Unknown',
    classes: 'border-border bg-light-grey text-ink-secondary',
    icon: Clock
  };
  const Icon = entry.icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium ${entry.classes}`}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{prefix ? `${prefix}: ${entry.label}` : entry.label}</span>
    </span>
  );
}
