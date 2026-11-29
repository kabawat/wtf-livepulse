import { Panel } from '../common/Panel.jsx';
import { formatDate } from '../../lib/format.js';

const AVATAR_BG = [
  'bg-[#1e3a5f]',
  'bg-[#3b2a5c]',
  'bg-[#4a2e2a]',
  'bg-[#1f4a3a]',
  'bg-[#4a3a1f]',
  'bg-[#2a3a5c]',
  'bg-[#4a2a45]',
  'bg-[#1f3f4a]',
];

function getInitials(name) {
  if (!name) return '—';
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
}

function getAvatarColor(name) {
  if (!name) return AVATAR_BG[0];
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) hash = (hash + name.charCodeAt(i)) % AVATAR_BG.length;
  return AVATAR_BG[hash];
}

export function ChurnTable({ data, loading, error, onRetry }) {
  const rows = data || [];
  const criticalCount = rows.filter((m) => m.risk_level === 'CRITICAL').length;

  return (
    <Panel
      title="Churn Risk Members"
      subtitle="Active members with no check-in for 45+ days"
      loading={loading && !data}
      error={error}
      onRetry={onRetry}
      className="h-full"
      action={
        criticalCount > 0 ? (
          <span className="rounded-full bg-crit/12 px-2.5 py-1 font-mono text-[11px] font-semibold text-crit">
            {criticalCount} critical
          </span>
        ) : null
      }
    >
      {rows.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted">No churn-risk members at this gym.</p>
      ) : (
        <div className="-mx-6 -mb-6 max-h-[392px] overflow-auto" data-testid="churn-table">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead className="sticky top-0 z-10 bg-card text-[11px] font-medium text-muted">
              <tr className="border-b border-line">
                <th className="py-2.5 pl-6 pr-3">Member</th>
                <th className="px-3 py-2.5">Last check-in</th>
                <th className="px-3 py-2.5">Inactive</th>
                <th className="py-2.5 pl-3 pr-6">Risk</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/60">
              {rows.map((m) => {
                const isCritical = m.risk_level === 'CRITICAL';
                const barWidth = Math.min(100, Math.round((m.days_inactive / 90) * 100));
                return (
                  <tr key={m.id} className="transition hover:bg-[#182133]">
                    <td className="py-2.5 pl-6 pr-3">
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full text-[11px] font-semibold text-text ${getAvatarColor(m.name)}`}
                        >
                          {getInitials(m.name)}
                        </span>
                        <span className="font-semibold text-text">{m.name}</span>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-xs text-muted">
                      {formatDate(m.last_checkin_at)}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <span className="min-w-[30px] font-mono text-text">{m.days_inactive}d</span>
                        <span className="h-1 w-[60px] overflow-hidden rounded-full bg-line">
                          <i
                            className={`block h-full ${isCritical ? 'bg-crit' : 'bg-warn'}`}
                            style={{ width: `${barWidth}%` }}
                          />
                        </span>
                      </div>
                    </td>
                    <td className="py-2.5 pl-3 pr-6">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          isCritical ? 'bg-crit/12 text-crit' : 'bg-warn/12 text-warn'
                        }`}
                      >
                        <span className="h-1.5 w-1.5 rounded-full bg-current" />
                        {isCritical ? 'Critical' : 'High'}
                      </span>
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
