import { ArrowRight, Calendar, CreditCard, FileCheck2, Shield } from 'lucide-react';
import Modal from '../ui/Modal';
import StatusBadge from '../StatusBadge';
import { formatCurrency, formatFrequency, formatTerm } from '../../utils/formatters';

export default function PolicyDetailModal({
  open,
  onClose,
  policy,
  onManagePayments,
  onFileClaim,
}) {
  if (!policy) return null;

  const isCancelled = policy.status === 'CANCELLED';

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      title={
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
          <Shield size={19} color="var(--brand-primary)" />
          <span>Policy {policy.policyNumber}</span>
        </span>
      }
      subtitle={`${policy.policyName} · Holder: ${policy.customerName}`}
      headerBadge={<StatusBadge value={policy.status} />}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Close
          </button>
          {!isCancelled && onFileClaim && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                onClose?.();
                onFileClaim(policy.policyNumber);
              }}
            >
              <FileCheck2 size={15} />
              <span>File Claim</span>
            </button>
          )}
          {!isCancelled && onManagePayments && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                onClose?.();
                onManagePayments(policy.policyNumber);
              }}
            >
              <CreditCard size={15} />
              <span>Manage Payments</span>
              <ArrowRight size={15} />
            </button>
          )}
        </>
      }
    >
      <div className="policy-card-meta-grid" style={{ marginBottom: '1rem' }}>
        <div>
          <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>Policy Type</span>
          <div style={{ marginTop: '0.2rem' }}>
            <StatusBadge value={policy.policyType} />
          </div>
        </div>
        <div>
          <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>Sum Insured</span>
          <strong className="tabular-nums" style={{ fontSize: '1rem' }}>
            {formatCurrency(policy.sumInsured)}
          </strong>
        </div>
        <div>
          <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>Coverage Period</span>
          <strong style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
            <Calendar size={13} color="var(--brand-primary)" />
            {policy.startDate} → {policy.maturityDate}
          </strong>
        </div>
        <div>
          <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>Term &amp; Mode</span>
          <strong>
            {policy.termMonths ? formatTerm(policy.termMonths) : 'Active Contract'}
            {policy.premiumFrequency ? ` · ${formatFrequency(policy.premiumFrequency)}` : ''}
          </strong>
        </div>
        {policy.premiumAmount !== undefined && (
          <div>
            <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>Installment Amount</span>
            <strong className="tabular-nums">{formatCurrency(policy.premiumAmount)}</strong>
          </div>
        )}
        <div>
          <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>Total Premium Payable</span>
          <strong className="tabular-nums">{formatCurrency(policy.totalPremiumPayable)}</strong>
        </div>
        {policy.totalPremiumPaid !== undefined && (
          <div>
            <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>Total Paid</span>
            <strong className="tabular-nums" style={{ color: 'var(--success)' }}>
              {formatCurrency(policy.totalPremiumPaid)}
            </strong>
          </div>
        )}
        {policy.remainingPremium !== undefined && (
          <div>
            <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>Remaining Balance</span>
            <strong className="tabular-nums" style={{ color: 'var(--brand-primary-dark)' }}>
              {formatCurrency(policy.remainingPremium)}
            </strong>
          </div>
        )}
      </div>

      {policy.customized && policy.customizationSummary && (
        <div className="alert alert-info" style={{ marginBottom: 0 }}>
          <div className="alert-content">
            <strong>Custom Plan Configuration:</strong>
            <div style={{ marginTop: '0.2rem', fontSize: '0.84rem' }}>{policy.customizationSummary}</div>
          </div>
        </div>
      )}
    </Modal>
  );
}
