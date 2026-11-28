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
    <section className={`rounded-xl border border-line bg-card p-5 ${className}`}>
      {(title || action) && (
        <header className="mb-4 flex items-center justify-between gap-3">
          <div>
            {title && <h2 className="text-sm font-semibold tracking-wide text-text">{title}</h2>}
            {subtitle && <p className="text-xs text-muted">{subtitle}</p>}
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
