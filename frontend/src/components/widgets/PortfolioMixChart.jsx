import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { formatCurrency } from '../../utils/formatters';

const TYPE_META = {
  LIFE: { label: 'Life Protection', color: 'var(--chart-term)' },
  TERM: { label: 'Term Life', color: 'var(--chart-term)' },
  HEALTH: { label: 'Health Cover', color: 'var(--chart-health)' },
  MOTOR: { label: 'Motor Shield', color: 'var(--chart-savings)' },
  SAVINGS: { label: 'Savings & Wealth', color: 'var(--chart-savings)' },
};

const FALLBACK_COLORS = ['var(--chart-term)', 'var(--chart-health)', 'var(--chart-savings)', 'var(--brand-primary)'];

export default function PortfolioMixChart({ policies = [] }) {
  const [hoveredType, setHoveredType] = useState(null);

  const breakdown = useMemo(() => {
    const active = policies.filter((p) => (p.policyStatus || p.status) !== 'LAPSED');
    const totalSum = active.reduce((acc, p) => acc + Number(p.sumInsured || 0), 0);
    const groups = {};

    for (const p of active) {
      const key = String(p.policyType || 'OTHER').toUpperCase();
      if (!groups[key]) {
        groups[key] = { sum: 0, count: 0 };
      }
      groups[key].sum += Number(p.sumInsured || 0);
      groups[key].count += 1;
    }

    const segments = Object.entries(groups)
      .filter(([, data]) => data.count > 0)
      .map(([type, data], idx) => {
        const meta = TYPE_META[type] || {
          label: type.charAt(0) + type.slice(1).toLowerCase(),
          color: FALLBACK_COLORS[idx % FALLBACK_COLORS.length],
        };
        return {
          type,
          label: meta.label,
          color: meta.color,
          sum: data.sum,
          count: data.count,
          pct: totalSum > 0 ? Math.round((data.sum / totalSum) * 100) : 0,
        };
      });

    return { totalSum, totalCount: active.length, segments };
  }, [policies]);

  const radius = 64;
  const strokeWidth = 18;
  const circumference = 2 * Math.PI * radius;

  let cumulativeFraction = 0;
  const arcs = breakdown.segments.map((seg) => {
    const fraction = breakdown.totalSum > 0 ? seg.sum / breakdown.totalSum : 0;
    const dashArray = `${Math.max(4, fraction * circumference)} ${circumference}`;
    const dashOffset = -cumulativeFraction * circumference;
    cumulativeFraction += fraction;
    return { ...seg, dashArray, dashOffset };
  });

  const focused = arcs.find((a) => a.type === hoveredType) || null;

  return (
    <div className="chart-layout">
      <div className="chart-ring-wrap" role="img" aria-label="Portfolio coverage mix by policy type">
        <svg viewBox="0 0 168 168" width="168" height="168">
          <circle
            cx="84"
            cy="84"
            r={radius}
            fill="none"
            stroke="var(--surface-muted)"
            strokeWidth={strokeWidth}
          />
          <g transform="rotate(-90 84 84)">
            {arcs.map((arc) => {
              const isFocused = hoveredType === arc.type;
              return (
                <motion.circle
                  key={arc.type}
                  cx="84"
                  cy="84"
                  r={radius}
                  fill="none"
                  stroke={arc.color}
                  strokeWidth={isFocused ? strokeWidth + 3 : strokeWidth}
                  strokeDasharray={arc.dashArray}
                  strokeDashoffset={arc.dashOffset}
                  strokeLinecap="butt"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: hoveredType && !isFocused ? 0.42 : 1 }}
                  transition={{ duration: 0.2 }}
                  style={{ cursor: 'pointer' }}
                  onMouseEnter={() => setHoveredType(arc.type)}
                  onMouseLeave={() => setHoveredType(null)}
                />
              );
            })}
          </g>
        </svg>

        <div className="chart-center-label">
          <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 600 }}>
            {focused ? focused.label : 'Active Cover'}
          </span>
          <strong
            className="tabular-nums"
            style={{ fontSize: '0.94rem', color: 'var(--text-primary)', marginTop: '0.1rem' }}
          >
            {focused ? `${focused.pct}%` : `${breakdown.totalCount} Plans`}
          </strong>
        </div>
      </div>

      <div className="chart-legend">
        {breakdown.segments.map((seg) => (
          <button
            key={seg.type}
            type="button"
            className={`chart-legend-row ${hoveredType === seg.type ? 'active' : ''}`}
            onMouseEnter={() => setHoveredType(seg.type)}
            onMouseLeave={() => setHoveredType(null)}
            onFocus={() => setHoveredType(seg.type)}
            onBlur={() => setHoveredType(null)}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
              <span className="chart-swatch" style={{ background: seg.color }} />
              <div style={{ textAlign: 'left' }}>
                <div style={{ fontWeight: 600, fontSize: '0.84rem', color: 'var(--text-primary)' }}>
                  {seg.label}
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  {seg.count} {seg.count === 1 ? 'policy' : 'policies'}
                </div>
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div className="tabular-nums" style={{ fontWeight: 700, fontSize: '0.86rem', color: 'var(--text-primary)' }}>
                {formatCurrency(seg.sum)}
              </div>
              <div className="tabular-nums" style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                {seg.pct}% share
              </div>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
