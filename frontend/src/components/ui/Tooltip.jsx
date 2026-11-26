import { useId, useState } from 'react';
import { HelpCircle } from 'lucide-react';

export default function Tooltip({ content, label = 'More information', children }) {
  const [open, setOpen] = useState(false);
  const tooltipId = useId();

  if (!content) return children || null;

  return (
    <span
      className="tooltip-wrap"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        className="tooltip-trigger"
        aria-label={label}
        aria-describedby={open ? tooltipId : undefined}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => setOpen((prev) => !prev)}
      >
        {children || <HelpCircle size={14} />}
      </button>
      {open && (
        <span id={tooltipId} role="tooltip" className="tooltip-bubble">
          {content}
        </span>
      )}
    </span>
  );
}
