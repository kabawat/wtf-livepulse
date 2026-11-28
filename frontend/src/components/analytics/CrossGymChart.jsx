import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import { Panel } from '../common/Panel.jsx';
import { formatCurrency } from '../../lib/format.js';

export function CrossGymChart({ data, loading, error, onRetry }) {
  const chartData = (data || []).map((g) => ({
    name: `#${g.rank} ${g.gym_name.replace('WTF Gyms — ', '')}`,
    revenue: g.total_revenue,
  }));

  return (
    <Panel
      title="Cross-Gym Revenue Ranking (30 Days)"
      subtitle="All 10 locations sorted by total membership revenue"
      loading={loading && (!data || data.length === 0)}
      error={error}
      onRetry={onRetry}
    >
      <div className="h-80 w-full" data-testid="cross-gym-chart">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={chartData}
            layout="vertical"
            margin={{ top: 5, right: 24, left: 110, bottom: 5 }}
          >
            <XAxis
              type="number"
              stroke="#64748b"
              fontSize={12}
              tickFormatter={(v) => `₹${Math.round(v / 1000)}k`}
            />
            <YAxis type="category" dataKey="name" stroke="#e2e8f0" fontSize={12} width={110} />
            <Tooltip
              contentStyle={{
                backgroundColor: '#0D0D1A',
                border: '1px solid #2a2a44',
                borderRadius: '8px',
                color: '#E2E8F0',
              }}
              formatter={(value) => [formatCurrency(value), '30d Revenue']}
            />
            <Bar dataKey="revenue" fill="#14b8a6" radius={[0, 6, 6, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Panel>
  );
}
