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
    classes: 'border-forest bg-forest text-ivory',
    icon: CheckCircle2
  },
  verified: {
    label: 'Verified',
    classes: 'border-forest/40 bg-ivory text-forest font-semibold',
    icon: ShieldCheck
  },
  pending: {
    label: 'Pending',
    classes: 'border-coral bg-coral-tint text-forest',
    icon: Clock
  },
  inactive: {
    label: 'Inactive',
    classes: 'border-ivory-border bg-ivory-muted text-forest-muted',
    icon: PauseCircle
  },
  blocked: {
    label: 'Blocked',
    classes: 'border-forest border-dashed bg-coral-tint text-forest font-semibold',
    icon: ShieldAlert
  },
  rejected: {
    label: 'Rejected',
    classes: 'border-forest border-dashed bg-coral-tint text-forest font-semibold',
    icon: XCircle
  },
  published: {
    label: 'Published',
    classes: 'border-forest/35 bg-ivory-surface text-forest',
    icon: CheckCircle2
  },
  withdrawn: {
    label: 'Withdrawn',
    classes: 'border-ivory-border border-dashed bg-ivory-muted text-forest-muted',
    icon: PauseCircle
  },
  expired: {
    label: 'Expired',
    classes: 'border-forest/35 border-dotted bg-ivory-muted text-forest-muted',
    icon: Clock
  },
  completed: {
    label: 'Completed',
    classes: 'border-forest/35 bg-ivory-surface text-forest',
    icon: CheckCircle2
  },
  processing: {
    label: 'Processing',
    classes: 'border-coral bg-coral text-forest font-semibold',
    icon: Clock
  },
  queued: {
    label: 'Queued',
    classes: 'border-coral bg-coral-tint text-forest font-semibold',
    icon: Clock
  },
  delivered: {
    label: 'Delivered',
    classes: 'border-forest bg-forest text-ivory',
    icon: CheckCircle2
  },
  read: {
    label: 'Read',
    classes: 'border-ivory-border bg-ivory-surface text-forest-muted',
    icon: CheckCircle2
  },
  engaged: {
    label: 'Engaged',
    classes: 'border-coral bg-coral text-forest font-semibold',
    icon: ShieldCheck
  },
  pending_approval: {
    label: 'Pending Approval',
    classes: 'border-coral bg-coral-tint text-forest font-semibold',
    icon: Clock
  },
  skipped_irrelevant: {
    label: 'Skipped (Irrelevant)',
    classes: 'border-ivory-border bg-ivory-muted text-forest-muted',
    icon: PauseCircle
  },
  failed_safety: {
    label: 'Safety Rejected',
    classes: 'border-forest border-dashed bg-coral-tint text-forest font-semibold',
    icon: ShieldAlert
  },
  failed: {
    label: 'Failed',
    classes: 'border-forest border-dashed bg-coral-tint text-forest font-semibold',
    icon: XCircle
  }
};

/**
 * Three-colour status indicator distinguishing state via icon, border pattern, tone, and text label.
 */
export function StatusBadge({ status, prefix = '' }) {
  const normalized = String(status || '').toLowerCase();
  const entry = STATUS_MAP[normalized] || {
    label: status || 'Unknown',
    classes: 'border-ivory-border bg-ivory-muted text-forest-muted',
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
