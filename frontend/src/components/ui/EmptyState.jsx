import { Inbox } from 'lucide-react';

export default function EmptyState({ icon: Icon = Inbox, title, description, action, compact = false }) {
  return (
    <div className="empty-state" style={compact ? { padding: '1.5rem 1rem' } : undefined}>
      <div className="empty-state-icon">
        <Icon size={22} />
      </div>
      {title && <strong style={{ color: 'var(--text-primary)', fontSize: '0.98rem' }}>{title}</strong>}
      {description && (
        <span style={{ fontSize: '0.88rem', color: 'var(--text-muted)', maxWidth: '46ch' }}>
          {description}
        </span>
      )}
      {action && <div style={{ marginTop: '0.35rem' }}>{action}</div>}
    </div>
  );
}
