export function Badge({ count }) {
  const safeCount = Number.isFinite(Number(count)) ? Number(count) : 0;
  return (
    <span
      data-testid="anomaly-badge"
      className={`inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 font-mono text-xs font-semibold ${
        safeCount > 0 ? 'bg-crit text-white' : 'bg-line text-muted'
      }`}
    >
      {safeCount}
    </span>
  );
}
