import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts';
import { Panel } from '../common/Panel.jsx';

const COLORS = ['#14b8a6', '#a78bfa'];

export function RatioDonut({ data, loading, error, onRetry }) {
  const chartData = data
    ? [
        { name: 'New Joiners', value: data.new, pct: data.new_pct },
        { name: 'Renewals', value: data.renewal, pct: data.renewal_pct },
      ]
    : [];

  const total = (data?.new || 0) + (data?.renewal || 0);

  return (
    <Panel
      title="New vs Renewal Ratio"
      subtitle="Memberships sold in last 30 days"
      loading={loading && !data}
      error={error}
      onRetry={onRetry}
    >
      {total === 0 ? (
        <p className="py-16 text-center text-sm text-muted">No payments in the last 30 days.</p>
      ) : (
        <div className="flex items-center gap-6" data-testid="ratio-donut">
          <div className="h-56 w-56 shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={chartData}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={55}
                  outerRadius={85}
                  paddingAngle={3}
                >
                  {chartData.map((entry, idx) => (
                    <Cell key={entry.name} fill={COLORS[idx % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0D0D1A',
                    border: '1px solid #2a2a44',
                    borderRadius: '8px',
                    color: '#E2E8F0',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="space-y-4">
            {chartData.map((item, idx) => (
              <div key={item.name} className="flex items-center gap-3">
                <span
                  className="h-3 w-3 rounded-full"
                  style={{ backgroundColor: COLORS[idx % COLORS.length] }}
                />
                <div>
                  <div className="text-sm font-medium text-text">{item.name}</div>
                  <div className="font-mono text-lg font-semibold text-text">
                    {item.pct}% <span className="text-xs text-muted">({item.value})</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </Panel>
  );
}
