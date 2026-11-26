import { motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Sparkles } from 'lucide-react';

export default function AgeEligibilityGauge({
  customerName,
  startDate,
  age,
  minEntryAge,
  maxEntryAge,
  valid,
  message,
  eligibleAlternatives = [],
  onSelectAlternative,
}) {
  if (age === null || age === undefined || minEntryAge === undefined || maxEntryAge === undefined) {
    return null;
  }

  const maxScale = Math.max(85, maxEntryAge + 10, age + 5);
  const leftPct = Math.max(0, Math.min(100, (minEntryAge / maxScale) * 100));
  const widthPct = Math.max(4, Math.min(100 - leftPct, ((maxEntryAge - minEntryAge) / maxScale) * 100));
  const markerPct = Math.max(2, Math.min(98, (age / maxScale) * 100));

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className={`age-gauge ${valid ? 'valid' : 'invalid'}`}
      role="status"
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 700, fontSize: '0.88rem' }}>
          {valid ? (
            <CheckCircle2 size={17} color="var(--success)" />
          ) : (
            <AlertTriangle size={17} color="var(--danger)" />
          )}
          <span style={{ color: valid ? 'var(--success)' : 'var(--danger)' }}>
            {valid ? 'Entry Age Eligible' : 'Outside Eligible Entry Age'}
          </span>
        </div>

        <span className={`badge ${valid ? 'badge-success' : 'badge-danger'}`}>
          {customerName ? `${customerName}: ` : ''}Age {age} yrs on {startDate}
        </span>
      </div>

      <div className="age-track" aria-hidden="true">
        <motion.div
          className="age-track-eligible"
          initial={false}
          animate={{ left: `${leftPct}%`, width: `${widthPct}%` }}
          transition={{ type: 'spring', stiffness: 280, damping: 28 }}
        />
        <motion.div
          className={`age-marker ${valid ? 'valid' : 'invalid'}`}
          initial={false}
          animate={{ left: `${markerPct}%` }}
          transition={{ type: 'spring', stiffness: 320, damping: 24 }}
          title={`Customer age: ${age} yrs`}
        />
      </div>

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: '0.75rem',
          color: 'var(--text-muted)',
        }}
      >
        <span>0 yrs</span>
        <span style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>
          Eligible Band: {minEntryAge}–{maxEntryAge} yrs
        </span>
        <span>{maxScale} yrs</span>
      </div>

      {!valid && message && (
        <p style={{ margin: '0.6rem 0 0', fontSize: '0.83rem', color: 'var(--alert-error-text)', fontWeight: 500 }}>
          {message}
        </p>
      )}

      {!valid && eligibleAlternatives.length > 0 && (
        <div style={{ marginTop: '0.65rem', display: 'flex', flexWrap: 'wrap', gap: '0.4rem', alignItems: 'center' }}>
          <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
            <Sparkles size={14} color="var(--brand-primary)" />
            Eligible plans for age {age}:
          </span>
          {eligibleAlternatives.map((alt) => (
            <button
              key={alt.productId}
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => onSelectAlternative?.(String(alt.productId))}
            >
              Switch to {alt.policyName} ({alt.minEntryAge}–{alt.maxEntryAge} yrs)
            </button>
          ))}
        </div>
      )}
    </motion.div>
  );
}
