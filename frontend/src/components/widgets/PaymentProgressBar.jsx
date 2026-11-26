import { motion } from 'framer-motion';
import { formatCurrency } from '../../utils/formatters';

export default function PaymentProgressBar({ totalPayable = 0, totalPaid = 0, totalPenalty = 0 }) {
  const payable = Number(totalPayable || 0);
  const paid = Number(totalPaid || 0);
  const penalty = Number(totalPenalty || 0);
  const denominator = Math.max(payable + penalty, paid, 1);

  const paidPct = Math.min(100, Math.round((paid / denominator) * 100));
  const penaltyPct = Math.min(100 - paidPct, Math.round((penalty / denominator) * 100));

  return (
    <div style={{ marginTop: '1rem' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: '0.8rem',
          marginBottom: '0.4rem',
          flexWrap: 'wrap',
          gap: '0.5rem',
        }}
      >
        <span style={{ fontWeight: 700, color: 'var(--text-secondary)' }}>
          Payment Completion: {paidPct}%
        </span>
        <div style={{ display: 'flex', gap: '0.9rem', fontSize: '0.76rem', color: 'var(--text-muted)' }}>
          <span>
            <strong style={{ color: 'var(--success)' }}>Paid:</strong> {formatCurrency(paid)}
          </span>
          {penalty > 0 && (
            <span>
              <strong style={{ color: 'var(--danger)' }}>Late Penalty:</strong> {formatCurrency(penalty)}
            </span>
          )}
        </div>
      </div>

      <div className="progress-track" role="progressbar" aria-valuenow={paidPct} aria-valuemin={0} aria-valuemax={100}>
        <motion.div
          className="progress-segment-paid"
          initial={{ width: 0 }}
          animate={{ width: `${paidPct}%` }}
          transition={{ type: 'spring', stiffness: 220, damping: 28 }}
        />
        {penaltyPct > 0 && (
          <motion.div
            className="progress-segment-penalty"
            initial={{ width: 0 }}
            animate={{ width: `${penaltyPct}%` }}
            transition={{ type: 'spring', stiffness: 220, damping: 28 }}
          />
        )}
      </div>
    </div>
  );
}
