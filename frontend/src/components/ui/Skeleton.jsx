export function Skeleton({ width = '100%', height = '16px', style = {} }) {
  return <div className="skeleton" style={{ width, height, ...style }} aria-hidden="true" />;
}

export function SkeletonCardGrid({ count = 4 }) {
  return (
    <div className="stats-grid" aria-busy="true" aria-label="Loading summary metrics">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="stat-card">
          <div className="stat-card-top">
            <Skeleton width="55%" height="12px" />
            <Skeleton width="36px" height="36px" style={{ borderRadius: '10px' }} />
          </div>
          <Skeleton width="72%" height="26px" style={{ marginTop: '0.4rem' }} />
        </div>
      ))}
    </div>
  );
}

export function SkeletonTable({ rows = 4, columns = 5 }) {
  return (
    <div className="table-wrap" style={{ padding: '1rem' }} aria-busy="true" aria-label="Loading table">
      <div style={{ display: 'grid', gap: '0.85rem' }}>
        {Array.from({ length: rows }).map((_, rIdx) => (
          <div
            key={rIdx}
            style={{
              display: 'grid',
              gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
              gap: '0.75rem',
            }}
          >
            {Array.from({ length: columns }).map((__, cIdx) => (
              <Skeleton key={cIdx} height="16px" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
