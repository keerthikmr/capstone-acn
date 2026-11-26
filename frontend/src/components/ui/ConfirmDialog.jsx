import { AlertTriangle } from 'lucide-react';
import Modal from './Modal';

export default function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'danger',
  loading = false,
  confirmDisabled = false,
  children,
}) {
  return (
    <Modal
      open={open}
      onClose={loading ? undefined : onClose}
      closeOnBackdrop={!loading}
      size="sm"
      title={
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
          <AlertTriangle
            size={20}
            color={variant === 'danger' ? 'var(--danger)' : 'var(--warning)'}
          />
          <span>{title}</span>
        </span>
      }
      footer={
        <>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
            disabled={loading}
          >
            {cancelLabel}
          </button>
          {onConfirm && (
            <button
              type="button"
              className={`btn ${variant === 'danger' ? 'btn-danger' : 'btn-primary'}`}
              onClick={onConfirm}
              disabled={loading || confirmDisabled}
            >
              {loading ? 'Processing...' : confirmLabel}
            </button>
          )}
        </>
      }
    >
      {message && <p style={{ marginTop: 0, color: 'var(--text-secondary)' }}>{message}</p>}
      {children}
    </Modal>
  );
}
