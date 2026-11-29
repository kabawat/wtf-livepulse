import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts';
import { Panel } from '../common/Panel.jsx';
import { formatNumber } from '../../lib/format.js';

const COLORS = ['#a78bfa', '#22c55e'];

export function RatioDonut({ data, loading, error, onRetry }) {
  const chartData = data
    ? [
        { name: 'Renewals', value: data.renewal, pct: data.renewal_pct, dot: 'bg-[#a78bfa]' },
        { name: 'New joiners', value: data.new, pct: data.new_pct, dot: 'bg-[#22c55e]' },
      ]
    : [];

  const total = (data?.new || 0) + (data?.renewal || 0);

  return (
    <Panel
      title="New vs Renewal"
      subtitle="Memberships sold · last 30 days"
      loading={loading && !data}
      error={error}
      onRetry={onRetry}
      className="h-full"
    >
      {total === 0 ? (
        <p className="py-16 text-center text-sm text-muted">No payments in the last 30 days.</p>
      ) : (
        <div
          className="flex flex-col items-center gap-6 sm:flex-row sm:gap-7"
          data-testid="ratio-donut"
        >
          <div className="relative h-[180px] w-[180px] shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={chartData}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={56}
                  outerRadius={82}
                  paddingAngle={3}
                  stroke="none"
                >
                  {chartData.map((entry, idx) => (
                    <Cell key={entry.name} fill={COLORS[idx % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0b0f17',
                    border: '1px solid #2a374f',
                    borderRadius: '8px',
                    color: '#e6ebf5',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
              <b className="font-mono text-[26px] font-semibold leading-none text-text">
                {formatNumber(total)}
              </b>
              <span className="mt-1 text-[11px] text-muted">memberships</span>
            </div>
          </div>

          <div className="grid w-full flex-1 gap-3.5">
            {chartData.map((item) => (
              <div
                key={item.name}
                className="rounded-[10px] border border-line bg-[#111723] px-3.5 py-3"
              >
                <div className="flex items-center gap-2 text-xs text-[#9aa6bd]">
                  <i className={`inline-block h-2 w-2 rounded-full ${item.dot}`} />
                  <span>{item.name}</span>
                </div>
                <div className="mt-1 font-mono text-xl font-semibold text-text">
                  {item.pct}%{' '}
                  <small className="text-xs font-medium text-muted">
                    · {formatNumber(item.value)}
                  </small>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </Panel>
  );
}
