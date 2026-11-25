export default function StatusBadge({ value }) {
  const normalized = String(value || '').toUpperCase();
  let cls = 'badge-neutral';

  if (['ACTIVE', 'PAID', 'FULLY_PAID', 'HIGH'].includes(normalized)) {
    cls = 'badge-success';
  } else if (['PARTIALLY_PAID', 'PENDING', 'MEDIUM'].includes(normalized)) {
    cls = 'badge-warning';
  } else if (['OVERDUE', 'LAPSED', 'CANCELLED', 'LOW'].includes(normalized)) {
    cls = 'badge-danger';
  } else if (['TERM', 'HEALTH', 'SAVINGS'].includes(normalized)) {
    cls = 'badge-info';
  }

  return <span className={`badge ${cls}`}>{normalized.replace(/_/g, ' ')}</span>;
}
