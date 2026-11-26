import { AnimatePresence, motion } from 'framer-motion';
import { CalendarRange, CheckCircle2, Receipt, ShieldCheck, Sparkles } from 'lucide-react';
import { formatCurrency, formatFrequency, formatTerm, monthsPerInstallment } from '../../utils/formatters';
import StatusBadge from '../StatusBadge';
import Tooltip from '../ui/Tooltip';

export default function PolicyCalculatorReceipt({
  product,
  customer,
  startDate,
  maturityDate,
  effectiveTermMonths,
  effectiveFrequency,
  effectivePremiumAmount,
  effectiveSumInsured,
  totalPremiumPayable,
  submitting,
  disabled,
  onOpenSchedulePreview,
}) {
  if (!product) {
    return (
      <div className="card sticky-summary">
        <div className="card-header">
          <h2>
            <Receipt size={18} color="var(--brand-primary)" />
            <span>Live Policy Quote</span>
          </h2>
        </div>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', margin: 0 }}>
          Select an insurance product to view live premium and schedule calculations.
        </p>
      </div>
    );
  }

  const installmentCount = Math.ceil(effectiveTermMonths / monthsPerInstallment(effectiveFrequency));

  return (
    <aside className="card sticky-summary" aria-label="Live Policy Quote Summary" aria-live="polite">
      <div className="card-header" style={{ marginBottom: '0.85rem' }}>
        <div>
          <h2>
            <Receipt size={18} color="var(--brand-primary)" />
            <span>Live Policy Quote</span>
          </h2>
          <p className="section-subtitle">Catalog pricing &amp; schedule summary</p>
        </div>
        <StatusBadge value={product.policyType} />
      </div>

      <div className="sub-panel" style={{ marginBottom: '1rem' }}>
        <div style={{ fontWeight: 700, fontSize: '0.98rem', color: 'var(--text-primary)' }}>
          {product.policyName}
        </div>
        <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
          Policyholder: <strong style={{ color: 'var(--text-primary)' }}>{customer?.fullName || 'Not selected'}</strong>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.45rem',
            marginTop: '0.65rem',
            paddingTop: '0.6rem',
            borderTop: '1px solid var(--border-subtle)',
            fontSize: '0.81rem',
            color: 'var(--text-secondary)',
          }}
        >
          <CalendarRange size={15} color="var(--brand-primary)" />
          <span className="tabular-nums">
            {startDate || '—'} → <strong>{maturityDate || '—'}</strong>
          </span>
        </div>
      </div>

      <div style={{ display: 'grid', gap: '0.55rem', fontSize: '0.87rem', marginBottom: '1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span style={{ color: 'var(--text-secondary)' }}>Sum Insured</span>
          <strong className="tabular-nums">{formatCurrency(effectiveSumInsured)}</strong>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span style={{ color: 'var(--text-secondary)' }}>Policy Tenure</span>
          <strong>{formatTerm(effectiveTermMonths)}</strong>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span style={{ color: 'var(--text-secondary)' }}>Billing Mode</span>
          <strong>{formatFrequency(effectiveFrequency)}</strong>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span style={{ color: 'var(--text-secondary)' }}>Scheduled Installments</span>
          <strong className="tabular-nums">{installmentCount} payments</strong>
        </div>
      </div>

      <div className="quote-highlight-box">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--brand-primary-dark)' }}>
            Per Installment
          </span>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={effectivePremiumAmount}
              initial={{ opacity: 0.5, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.16 }}
              className="tabular-nums"
              style={{
                fontSize: '1.35rem',
                fontWeight: 800,
                color: 'var(--brand-primary-dark)',
                fontFamily: 'var(--font-display)',
              }}
            >
              {formatCurrency(effectivePremiumAmount)}
            </motion.span>
          </AnimatePresence>
        </div>
        <div className="quote-highlight-divider">
          <span style={{ color: 'var(--brand-primary-dark)' }}>Total Payable ({installmentCount}x)</span>
          <strong className="tabular-nums" style={{ color: 'var(--brand-primary-dark)' }}>
            {formatCurrency(totalPremiumPayable)}
          </strong>
        </div>
      </div>

      {onOpenSchedulePreview && (
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          style={{ width: '100%', marginBottom: '0.6rem' }}
          onClick={onOpenSchedulePreview}
        >
          <Sparkles size={15} />
          <span>Preview Installment Schedule ({installmentCount})</span>
        </button>
      )}

      <button
        type="submit"
        className="btn btn-primary btn-lg"
        style={{ width: '100%' }}
        disabled={disabled}
      >
        <ShieldCheck size={18} />
        <span>{submitting ? 'Registering Policy...' : 'Confirm Policy Registration'}</span>
      </button>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '0.35rem',
          marginTop: '0.7rem',
          fontSize: '0.77rem',
          color: 'var(--text-muted)',
        }}
      >
        <CheckCircle2 size={13} color="var(--success)" />
        <span>1-month grace window included per installment</span>
        <Tooltip
          label="Grace period details"
          content="Each installment can be settled up to 1 calendar month after its due date without late penalty. Payments after grace incur a 10% late fee."
        />
      </div>
    </aside>
  );
}
