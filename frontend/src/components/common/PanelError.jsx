export function PanelError({ message, onRetry }) {
  return (
    <div
      role="alert"
      className="flex items-center justify-between gap-3 rounded-lg border border-crit/40 bg-crit/10 px-4 py-3 text-sm text-crit"
    >
      <span>{message || 'Failed to load data'}</span>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="rounded border border-crit/50 px-2.5 py-1 text-xs font-medium hover:bg-crit/20"
        >
          Retry
        </button>
      )}
    </div>
  );
}
