import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { Panel } from '../common/Panel.jsx';
import { formatCurrency } from '../../lib/format.js';

const RANGES = ['7d', '30d', '90d'];
const PLAN_COLORS = { monthly: '#14b8a6', quarterly: '#38bdf8', annual: '#a78bfa' };

export function RevenueByPlan({ data, dateRange, onDateRangeChange, loading, error, onRetry }) {
  const chartData = (data || []).map((d) => ({
    plan: d.plan_type.charAt(0).toUpperCase() + d.plan_type.slice(1),
    plan_type: d.plan_type,
    revenue: d.total_revenue,
    payments: d.payments,
  }));

  return (
    <Panel
      title="Revenue by Plan Type"
      subtitle={`Membership sales over last ${dateRange}`}
      loading={loading && !data}
      error={error}
      onRetry={onRetry}
      action={
        <div className="flex rounded-lg border border-line bg-bg p-0.5">
          {RANGES.map((r) => (
            <button
              key={r}
              type="button"
              data-testid={`range-${r}`}
              onClick={() => onDateRangeChange(r)}
              className={`rounded px-2.5 py-1 font-mono text-xs transition ${
                dateRange === r ? 'bg-accent text-bg font-semibold' : 'text-muted hover:text-text'
              }`}
            >
              {r}
            </button>
          ))}
        </div>
      }
    >
      <div className="h-64 w-full" data-testid="revenue-by-plan">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 10, right: 16, left: 10, bottom: 5 }}>
            <XAxis dataKey="plan" stroke="#64748b" fontSize={12} />
            <YAxis
              stroke="#64748b"
              fontSize={12}
              tickFormatter={(v) => `₹${Math.round(v / 1000)}k`}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: '#0D0D1A',
                border: '1px solid #2a2a44',
                borderRadius: '8px',
                color: '#E2E8F0',
              }}
              formatter={(value) => [formatCurrency(value), 'Revenue']}
            />
            <Bar dataKey="revenue" radius={[6, 6, 0, 0]}>
              {chartData.map((entry) => (
                <Cell key={entry.plan_type} fill={PLAN_COLORS[entry.plan_type] || '#14b8a6'} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Panel>
  );
}
