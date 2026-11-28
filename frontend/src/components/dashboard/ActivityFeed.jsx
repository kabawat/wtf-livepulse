import { useEffect, useRef } from 'react';
import { useStore } from '../../store/useStore.js';
import { Panel } from '../common/Panel.jsx';
import { formatCurrency, formatTime } from '../../lib/format.js';

const TYPE_STYLES = {
  CHECKIN: { label: 'CHECK-IN', cls: 'bg-ok/15 text-ok border-ok/30' },
  CHECKOUT: { label: 'CHECK-OUT', cls: 'bg-muted/15 text-muted border-muted/30' },
  PAYMENT: { label: 'PAYMENT', cls: 'bg-accent/15 text-accent border-accent/30' },
};

export function ActivityFeed({ onRetry }) {
  const feed = useStore((s) => s.feed);
  const loading = useStore((s) => s.loading.events);
  const error = useStore((s) => s.errors.events);
  const listRef = useRef(null);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = 0;
    }
  }, [feed]);

  return (
    <Panel
      title="Live Activity Feed"
      subtitle="Last 20 events across all gyms"
      loading={loading && feed.length === 0}
      error={error && feed.length === 0 ? error : null}
      onRetry={onRetry}
    >
      {feed.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted">No recent activity yet.</p>
      ) : (
        <ul
          ref={listRef}
          data-testid="activity-feed"
          className="max-h-96 divide-y divide-line overflow-y-auto pr-1"
        >
          {feed.map((ev, idx) => {
            const style = TYPE_STYLES[ev.type] || TYPE_STYLES.CHECKIN;
            return (
              <li
                key={`${ev.type}-${ev.gym_id}-${ev.member_name}-${ev.timestamp}-${idx}`}
                className="flex items-center justify-between gap-3 py-2.5 text-sm"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={`shrink-0 rounded border px-2 py-0.5 font-mono text-xs font-semibold ${style.cls}`}
                  >
                    {style.label}
                  </span>
                  <span className="truncate font-medium text-text">{ev.member_name || '—'}</span>
                  <span className="truncate text-xs text-muted">{ev.gym_name || '—'}</span>
                  {ev.type === 'PAYMENT' && ev.amount != null && (
                    <span className="font-mono text-xs text-accent">
                      {formatCurrency(ev.amount)} ({ev.plan_type})
                    </span>
                  )}
                </div>
                <span className="shrink-0 font-mono text-xs text-muted">
                  {formatTime(ev.timestamp)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
