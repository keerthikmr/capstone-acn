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

  const statusValue = policy.policyStatus || policy.status;
  const isLapsed = statusValue === 'LAPSED';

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
      headerBadge={<StatusBadge value={policy.fullyPaid ? 'FULLY_PAID' : statusValue} />}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Close
          </button>
          {!isLapsed && onFileClaim && (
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
          {!isLapsed && onManagePayments && (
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
      <div className="policy-card-meta-grid" style={{ marginBottom: '0.5rem' }}>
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
            {policy.policyStartDate} → {policy.policyMaturityDate}
          </strong>
        </div>
        <div>
          <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem' }}>Term &amp; Mode</span>
          <strong>
            {policy.policyTermYears ? formatTerm(policy.policyTermYears) : 'Active Contract'}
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
    </Modal>
  );
}
