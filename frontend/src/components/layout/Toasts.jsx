import { useEffect } from 'react';
import { useStore } from '../../store/useStore.js';

export function Toasts() {
  const toasts = useStore((s) => s.toasts);
  const dismissToast = useStore((s) => s.dismissToast);

  useEffect(() => {
    if (toasts.length === 0) return undefined;
    const timer = setTimeout(() => dismissToast(toasts[0].id), 5000);
    return () => clearTimeout(timer);
  }, [toasts, dismissToast]);

  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed right-3 bottom-5 left-3 z-50 flex flex-col gap-2 sm:right-5 sm:left-auto sm:w-96"
      data-testid="toasts"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-sm shadow-lg ${
            t.severity === 'critical'
              ? 'border-crit/60 bg-card text-crit'
              : 'border-warn/60 bg-card text-warn'
          }`}
        >
          <span>{t.message}</span>
          <button
            type="button"
            onClick={() => dismissToast(t.id)}
            className="text-xs text-muted hover:text-text"
          >
            ✕
          </button>
        </div>
      ))}
    </div>
  );
}
