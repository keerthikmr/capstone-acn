import { useEffect, useState } from 'react';
import { useReducedMotion } from 'framer-motion';

export default function AnimatedCounter({ value = 0, formatter, duration = 480 }) {
  const numericTarget = Number(value) || 0;
  const shouldReduceMotion = useReducedMotion();
  const [displayValue, setDisplayValue] = useState(numericTarget);

  useEffect(() => {
    if (shouldReduceMotion || duration <= 0) {
      setDisplayValue(numericTarget);
      return;
    }

    let frameId = null;
    const startVal = 0;
    const startTime = performance.now();

    const step = (now) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      // Smooth ease-out cubic
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayValue(startVal + (numericTarget - startVal) * eased);
      if (progress < 1) {
        frameId = requestAnimationFrame(step);
      } else {
        setDisplayValue(numericTarget);
      }
    };

    frameId = requestAnimationFrame(step);
    return () => {
      if (frameId !== null) cancelAnimationFrame(frameId);
    };
  }, [numericTarget, duration, shouldReduceMotion]);

  const formatted = formatter ? formatter(displayValue) : Math.round(displayValue).toLocaleString('en-IN');
  return <span className="tabular-nums">{formatted}</span>;
}
