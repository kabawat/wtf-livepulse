import { Panel } from '../common/Panel.jsx';
import { formatCurrency } from '../../lib/format.js';

export function CrossGymChart({ data, loading, error, onRetry }) {
  const rows = data || [];
  const totalRevenue = rows.reduce((sum, g) => sum + (g.total_revenue || 0), 0);
  const maxRevenue = Math.max(1, ...rows.map((g) => g.total_revenue || 0));

  return (
    <Panel
      title="Cross-Gym Revenue Ranking"
      subtitle="All 10 locations · membership revenue · 30 days"
      loading={loading && rows.length === 0}
      error={error}
      onRetry={onRetry}
      className="h-full"
    >
      {rows.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted">No cross-gym revenue data.</p>
      ) : (
        <ol className="grid gap-3" data-testid="cross-gym-chart">
          {rows.map((g, idx) => {
            const rankNum = String(g.rank || idx + 1).padStart(2, '0');
            const isTop = idx < 3;
            const isLow = idx >= rows.length - 2;
            const share = totalRevenue > 0 ? Math.round((g.total_revenue / totalRevenue) * 100) : 0;
            const width = Math.round(((g.total_revenue || 0) / maxRevenue) * 100);
            const shortName = g.gym_name.replace('WTF Gyms — ', '');

            return (
              <li
                key={g.gym_id || g.gym_name}
                className="grid grid-cols-[26px_1fr] items-center gap-3"
              >
                <span
                  className={`font-mono text-xs ${
                    isTop ? 'font-semibold text-accent' : 'text-muted'
                  }`}
                >
                  {rankNum}
                </span>
                <div>
                  <div className="mb-1.5 flex items-baseline justify-between gap-2">
                    <span className="truncate text-[13px] font-medium text-text">{shortName}</span>
                    <span className="shrink-0 font-mono text-[13px] font-semibold text-text">
                      {formatCurrency(g.total_revenue)}
                      <small className="ml-1.5 text-[11px] font-medium text-muted">{share}%</small>
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-[#111723]">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        isTop
                          ? 'bg-gradient-to-r from-[#16a34a] to-[#22c55e]'
                          : isLow
                            ? 'bg-warn/55'
                            : 'bg-accent/45'
                      }`}
                      style={{ width: `${width}%` }}
                    />
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </Panel>
  );
}
