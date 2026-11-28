import { Panel } from '../common/Panel.jsx';
import { formatDate } from '../../lib/format.js';

export function ChurnTable({ data, loading, error, onRetry }) {
  const rows = data || [];

  return (
    <Panel
      title="Churn Risk Members"
      subtitle="Active members inactive for 45+ days"
      loading={loading && !data}
      error={error}
      onRetry={onRetry}
    >
      {rows.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted">No churn-risk members at this gym.</p>
      ) : (
        <div className="max-h-72 overflow-y-auto" data-testid="churn-table">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 bg-card text-xs uppercase text-muted">
              <tr className="border-b border-line">
                <th className="py-2 pr-3">Member</th>
                <th className="py-2 pr-3">Last Check-in</th>
                <th className="py-2 pr-3">Days Inactive</th>
                <th className="py-2">Risk Level</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/60">
              {rows.map((m) => (
                <tr key={m.id}>
                  <td className="py-2 pr-3 font-medium text-text">{m.name}</td>
                  <td className="py-2 pr-3 font-mono text-xs text-muted">
                    {formatDate(m.last_checkin_at)}
                  </td>
                  <td className="py-2 pr-3 font-mono text-text">{m.days_inactive}d</td>
                  <td className="py-2">
                    <span
                      className={`rounded border px-2 py-0.5 font-mono text-xs font-semibold ${
                        m.risk_level === 'CRITICAL'
                          ? 'border-crit/40 bg-crit/15 text-crit'
                          : 'border-warn/40 bg-warn/15 text-warn'
                      }`}
                    >
                      {m.risk_level}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
