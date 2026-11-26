import { motion } from 'framer-motion';

export default function SegmentedControl({
  options,
  value,
  onChange,
  layoutId,
  ariaLabel,
  size = 'md',
}) {
  const pillStyle = size === 'sm' ? { padding: '0.34rem 0.65rem', fontSize: '0.78rem' } : undefined;

  return (
    <div className="segmented-control" role="group" aria-label={ariaLabel}>
      {options.map((opt) => {
        const Icon = opt.icon;
        const active = value === opt.value;
        return (
          <button
            key={String(opt.value)}
            type="button"
            className={`segmented-btn ${active ? 'active' : ''}`}
            style={pillStyle}
            onClick={() => onChange(opt.value)}
            aria-pressed={active}
            title={opt.title || opt.label}
          >
            {active && layoutId && (
              <motion.span
                layoutId={layoutId}
                className="segmented-active-pill"
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
              />
            )}
            {Icon && <Icon size={size === 'sm' ? 13 : 14} />}
            {opt.label && <span>{opt.label}</span>}
          </button>
        );
      })}
    </div>
  );
}
