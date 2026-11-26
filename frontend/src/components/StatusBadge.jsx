import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  HeartPulse,
  Landmark,
  Shield,
  Sparkles,
  XCircle,
} from 'lucide-react';

export default function StatusBadge({ value }) {
  const normalized = String(value || '').toUpperCase();
  let cls = 'badge-neutral';
  let Icon = null;

  if (
    [
      'ACTIVE',
      'PAID',
      'FULLY_PAID',
      'HIGH',
      'APPROVED',
      'COMPLIANT',
      'VALID',
      'AVAILABLE',
      'VERIFIED',
    ].includes(normalized)
  ) {
    cls = 'badge-success';
    Icon = CheckCircle2;
  } else if (
    [
      'PARTIALLY_PAID',
      'PENDING',
      'MEDIUM',
      'PENDING_REVIEW',
      'PENDING_DOCUMENTS',
      'UNVERIFIED',
      'IN_GRACE',
    ].includes(normalized)
  ) {
    cls = 'badge-warning';
    Icon = Clock;
  } else if (
    [
      'OVERDUE',
      'LAPSED',
      'CANCELLED',
      'LOW',
      'REJECTED',
      'NON_COMPLIANT',
      'INVALID',
      'NOT_AVAILABLE',
      'DEFAULT_DETECTED',
      'PAST_GRACE',
    ].includes(normalized)
  ) {
    cls = 'badge-danger';
    Icon = ['PAST_GRACE', 'OVERDUE', 'DEFAULT_DETECTED'].includes(normalized)
      ? AlertTriangle
      : XCircle;
  } else if (normalized === 'TERM') {
    cls = 'badge-info';
    Icon = Shield;
  } else if (normalized === 'HEALTH') {
    cls = 'badge-info';
    Icon = HeartPulse;
  } else if (normalized === 'SAVINGS') {
    cls = 'badge-info';
    Icon = Landmark;
  } else if (['UPCOMING_DUE', 'MATURITY_SOON'].includes(normalized)) {
    cls = 'badge-info';
    Icon = Clock;
  } else if (normalized === 'AI' || normalized === 'LIVE_AI') {
    cls = 'badge-ai';
    Icon = Sparkles;
  }

  return (
    <span className={`badge ${cls}`}>
      {Icon && <Icon size={12} strokeWidth={2.2} />}
      <span>{normalized.replace(/_/g, ' ')}</span>
    </span>
  );
}
