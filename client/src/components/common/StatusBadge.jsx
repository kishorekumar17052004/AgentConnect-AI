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
    classes: 'border-success/30 bg-emerald-50 text-success',
    icon: CheckCircle2
  },
  verified: {
    label: 'Verified',
    classes: 'border-success/30 bg-emerald-50 text-success',
    icon: ShieldCheck
  },
  pending: {
    label: 'Pending',
    classes: 'border-warning/30 bg-amber-50 text-warning',
    icon: Clock
  },
  inactive: {
    label: 'Inactive',
    classes: 'border-border bg-slate-100 text-slate-700',
    icon: PauseCircle
  },
  blocked: {
    label: 'Blocked',
    classes: 'border-danger/30 bg-red-50 text-danger',
    icon: ShieldAlert
  },
  rejected: {
    label: 'Rejected',
    classes: 'border-danger/30 bg-red-50 text-danger',
    icon: XCircle
  },
  published: {
    label: 'Published',
    classes: 'border-success/30 bg-emerald-50 text-success',
    icon: CheckCircle2
  },
  withdrawn: {
    label: 'Withdrawn',
    classes: 'border-border bg-slate-100 text-slate-700',
    icon: PauseCircle
  },
  expired: {
    label: 'Expired',
    classes: 'border-warning/30 bg-amber-50 text-warning',
    icon: Clock
  },
  completed: {
    label: 'Completed',
    classes: 'border-success/30 bg-emerald-50 text-success',
    icon: CheckCircle2
  },
  processing: {
    label: 'Processing',
    classes: 'border-primary/30 bg-blue-50 text-primary',
    icon: Clock
  },
  queued: {
    label: 'Queued',
    classes: 'border-primary/30 bg-blue-50 text-primary',
    icon: Clock
  },
  delivered: {
    label: 'Delivered',
    classes: 'border-success/30 bg-emerald-50 text-success',
    icon: CheckCircle2
  },
  read: {
    label: 'Read',
    classes: 'border-border bg-slate-100 text-slate-700',
    icon: CheckCircle2
  },
  engaged: {
    label: 'Engaged',
    classes: 'border-success/30 bg-emerald-50 text-success',
    icon: ShieldCheck
  },
  pending_approval: {
    label: 'Pending Approval',
    classes: 'border-warning/30 bg-amber-50 text-warning',
    icon: Clock
  },
  skipped_irrelevant: {
    label: 'Skipped (Irrelevant)',
    classes: 'border-border bg-slate-100 text-slate-700',
    icon: PauseCircle
  },
  failed_safety: {
    label: 'Safety Rejected',
    classes: 'border-danger/30 bg-red-50 text-danger',
    icon: ShieldAlert
  },
  failed: {
    label: 'Failed',
    classes: 'border-danger/30 bg-red-50 text-danger',
    icon: XCircle
  }
};

/**
 * Accessible status indicator combining icon, border, color, and explicit text label.
 */
export function StatusBadge({ status, prefix = '' }) {
  const normalized = String(status || '').toLowerCase();
  const entry = STATUS_MAP[normalized] || {
    label: status || 'Unknown',
    classes: 'border-border bg-slate-100 text-slate-700',
    icon: Clock
  };
  const Icon = entry.icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${entry.classes}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{prefix ? `${prefix}: ${entry.label}` : entry.label}</span>
    </span>
  );
}
