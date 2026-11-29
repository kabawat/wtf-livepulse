import { Skeleton } from './Skeleton.jsx';
import { PanelError } from './PanelError.jsx';

export function Panel({
  title,
  subtitle,
  action,
  loading,
  error,
  onRetry,
  children,
  className = '',
}) {
  return (
    <section
      className={`rounded-[14px] border border-line bg-card bg-gradient-to-b from-white/[0.015] to-transparent p-4 sm:p-6 ${className}`}
    >
      {(title || action) && (
        <header className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            {title && <h2 className="text-[15px] font-semibold text-text">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
          </div>
          {action}
        </header>
      )}
      {error ? (
        <PanelError message={error} onRetry={onRetry} />
      ) : loading ? (
        <div className="space-y-3" data-testid="panel-skeleton">
          <Skeleton className="h-8 w-1/2" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : (
        children
      )}
    </section>
  );
}
