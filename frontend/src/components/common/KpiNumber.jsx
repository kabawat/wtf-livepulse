import { useCountUp } from '../../hooks/useCountUp.js';

export function KpiNumber({ value, formatter = (v) => String(v), className = '' }) {
  const animated = useCountUp(value, 400);
  if (animated === null) {
    return <span className={`font-mono text-4xl font-bold ${className}`}>—</span>;
  }
  return <span className={`font-mono text-4xl font-bold ${className}`}>{formatter(animated)}</span>;
}
