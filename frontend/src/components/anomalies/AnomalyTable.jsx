import { useState } from 'react';
import { useStore } from '../../store/useStore.js';
import { Panel } from '../common/Panel.jsx';
import { formatDateTime } from '../../lib/format.js';

const TYPE_LABELS = {
  zero_checkins: 'Zero Check-ins',
  capacity_breach: 'Capacity Breach',
  revenue_drop: 'Revenue Drop',
};

export function AnomalyTable({ onRetry }) {
  const byId = useStore((s) => s.anomalies.byId);
  const order = useStore((s) => s.anomalies.order);
  const loading = useStore((s) => s.loading.anomalies);
  const error = useStore((s) => s.errors.anomalies);
  const dismissAnomaly = useStore((s) => s.dismissAnomaly);
  const [confirmId, setConfirmId] = useState(null);

  const items = order.map((id) => byId[id]).filter(Boolean);

  return (
    <Panel
      title="Anomaly Detection Log"
      subtitle="Active alerts and anomalies resolved within the last 24 hours"
      loading={loading && items.length === 0}
      error={error && items.length === 0 ? error : null}
      onRetry={onRetry}
    >
      {items.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted">
          No active or recently resolved anomalies.
        </p>
      ) : (
        <div className="overflow-x-auto" data-testid="anomaly-table">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line text-xs uppercase text-muted">
              <tr>
                <th className="py-2.5 pr-4">Gym Name</th>
                <th className="py-2.5 pr-4">Anomaly Type</th>
                <th className="py-2.5 pr-4">Severity</th>
                <th className="py-2.5 pr-4">Time Detected</th>
                <th className="py-2.5 pr-4">Status</th>
                <th className="py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/60">
              {items.map((a) => {
                const statusText = a.resolved ? 'Resolved' : a.dismissed ? 'Dismissed' : 'Active';
                const canDismiss = !a.resolved && !a.dismissed && a.severity === 'warning';
                return (
                  <tr key={a.id} className={a.resolved ? 'opacity-65' : ''}>
                    <td className="py-3 pr-4 font-medium text-text">{a.gym_name}</td>
                    <td className="py-3 pr-4">
                      <div className="font-medium text-text">{TYPE_LABELS[a.type] || a.type}</div>
                      <div className="text-xs text-muted">{a.message}</div>
                    </td>
                    <td className="py-3 pr-4">
                      <span
                        className={`rounded border px-2 py-0.5 font-mono text-xs font-semibold uppercase ${
                          a.severity === 'critical'
                            ? 'border-crit/40 bg-crit/15 text-crit'
                            : 'border-warn/40 bg-warn/15 text-warn'
                        }`}
                      >
                        {a.severity}
                      </span>
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs text-muted">
                      {formatDateTime(a.detected_at)}
                    </td>
                    <td className="py-3 pr-4">
                      <span
                        className={`font-mono text-xs font-semibold ${
                          a.resolved ? 'text-ok' : a.dismissed ? 'text-muted' : 'text-crit'
                        }`}
                      >
                        {statusText}
                      </span>
                    </td>
                    <td className="py-3 text-right">
                      {canDismiss ? (
                        confirmId === a.id ? (
                          <span className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                dismissAnomaly(a.id);
                                setConfirmId(null);
                              }}
                              className="rounded bg-warn px-2 py-1 text-xs font-semibold text-bg hover:opacity-90"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmId(null)}
                              className="rounded border border-line px-2 py-1 text-xs text-muted hover:text-text"
                            >
                              Cancel
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmId(a.id)}
                            className="rounded border border-line px-2.5 py-1 text-xs font-medium text-text hover:border-warn hover:text-warn"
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
        </div>
      )}
    </Panel>
  );
}
