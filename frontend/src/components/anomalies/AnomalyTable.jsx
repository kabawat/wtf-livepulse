import { useState } from 'react';
import { useStore } from '../../store/useStore.js';
import { Panel } from '../common/Panel.jsx';
import { formatDateTime } from '../../lib/format.js';

const TYPE_LABELS = {
  zero_checkins: 'Zero Check-ins',
  capacity_breach: 'Capacity Breach',
  revenue_drop: 'Revenue Drop',
};

const FILTERS = [
  { id: 'ALL', label: 'All' },
  { id: 'ACTIVE', label: 'Active' },
  { id: 'RESOLVED', label: 'Resolved' },
];

export function AnomalyTable({ onRetry }) {
  const byId = useStore((s) => s.anomalies.byId);
  const order = useStore((s) => s.anomalies.order);
  const loading = useStore((s) => s.loading.anomalies);
  const error = useStore((s) => s.errors.anomalies);
  const dismissAnomaly = useStore((s) => s.dismissAnomaly);
  const [confirmId, setConfirmId] = useState(null);
  const [filter, setFilter] = useState('ALL');
  const [query, setQuery] = useState('');

  const items = order.map((id) => byId[id]).filter(Boolean);
  const activeCount = items.filter((a) => !a.resolved).length;
  const resolvedCount = items.filter((a) => a.resolved).length;
  const counts = { ALL: items.length, ACTIVE: activeCount, RESOLVED: resolvedCount };

  const visible = items.filter((a) => {
    if (filter === 'ACTIVE' && a.resolved) return false;
    if (filter === 'RESOLVED' && !a.resolved) return false;
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      const label = (TYPE_LABELS[a.type] || a.type).toLowerCase();
      return a.gym_name.toLowerCase().includes(q) || label.includes(q);
    }
    return true;
  });

  return (
    <Panel
      title="Anomaly Detection Log"
      subtitle="Active alerts and anomalies resolved within the last 24 hours"
      loading={loading && items.length === 0}
      error={error && items.length === 0 ? error : null}
      onRetry={onRetry}
      action={
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search gym or type"
              className="w-44 rounded-lg border border-line bg-[#111723] py-1.5 pl-8 pr-3 text-xs text-text placeholder:text-muted focus:border-accent focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-1.5">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                  filter === f.id
                    ? 'border-text bg-text text-bg'
                    : 'border-line text-[#9aa6bd] hover:border-[#2a374f] hover:text-text'
                }`}
              >
                {f.label} <span className="ml-0.5 font-mono">{counts[f.id]}</span>
              </button>
            ))}
          </div>
        </div>
      }
    >
      <div className="-mx-6 overflow-x-auto" data-testid="anomaly-table">
        {visible.length === 0 ? (
          <p className="px-6 py-10 text-center text-sm text-muted">
            No active or recently resolved anomalies.
          </p>
        ) : (
          <table className="w-full border-collapse text-left text-sm">
            <thead className="border-y border-line bg-[#111723] text-[11px] font-medium uppercase tracking-wider text-muted">
              <tr>
                <th className="py-2.5 pl-6 pr-3">Gym Name</th>
                <th className="px-3 py-2.5">Anomaly</th>
                <th className="px-3 py-2.5">Severity</th>
                <th className="px-3 py-2.5">Detected</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="py-2.5 pl-3 pr-6 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/60">
              {visible.map((a) => {
                const isCrit = a.severity === 'critical';
                const statusText = a.resolved ? 'Resolved' : a.dismissed ? 'Dismissed' : 'Active';
                const canDismiss = !a.resolved && !a.dismissed && a.severity === 'warning';
                return (
                  <tr
                    key={a.id}
                    className={`transition hover:bg-[#182133] ${a.resolved ? 'opacity-75' : ''}`}
                  >
                    <td
                      className={`border-l-[3px] py-3.5 pl-5 pr-3 font-medium text-text ${
                        isCrit ? 'border-l-crit' : 'border-l-warn'
                      }`}
                    >
                      {a.gym_name}
                    </td>
                    <td className="px-3 py-3.5">
                      <div className="font-semibold text-text">{TYPE_LABELS[a.type] || a.type}</div>
                      <div className="mt-0.5 text-xs text-muted">{a.message}</div>
                    </td>
                    <td className="px-3 py-3.5">
                      <span
                        className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider ${
                          isCrit ? 'bg-crit/12 text-crit' : 'bg-warn/12 text-warn'
                        }`}
                      >
                        {a.severity}
                      </span>
                    </td>
                    <td className="px-3 py-3.5 font-mono text-xs text-muted">
                      {formatDateTime(a.detected_at)}
                    </td>
                    <td className="px-3 py-3.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          a.resolved
                            ? 'bg-accent/12 text-accent'
                            : a.dismissed
                              ? 'bg-line text-[#9aa6bd]'
                              : 'bg-crit/12 text-crit'
                        }`}
                      >
                        {a.resolved ? '✓ ' : '● '}
                        {statusText}
                      </span>
                    </td>
                    <td className="py-3.5 pl-3 pr-6 text-right">
                      {canDismiss ? (
                        confirmId === a.id ? (
                          <span className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                dismissAnomaly(a.id);
                                setConfirmId(null);
                              }}
                              className="rounded-md bg-warn px-2.5 py-1 text-xs font-semibold text-bg hover:opacity-90"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmId(null)}
                              className="rounded-md border border-line px-2.5 py-1 text-xs text-[#9aa6bd] hover:text-text"
                            >
                              Cancel
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmId(a.id)}
                            className="rounded-md border border-line px-2.5 py-1 text-xs font-medium text-text transition hover:border-warn hover:text-warn"
                          >
                            Dismiss
                          </button>
                        )
                      ) : (
                        <span className="text-xs text-muted">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <div className="mt-3 flex items-center justify-between border-t border-line pt-3 text-xs text-muted">
        <span>
          Showing {visible.length} of {items.length} events
        </span>
        <span>Older than 24h moves to history</span>
      </div>
    </Panel>
  );
}
