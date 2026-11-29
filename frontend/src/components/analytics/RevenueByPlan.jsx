import { Panel } from '../common/Panel.jsx';
import { formatCurrency, formatNumber } from '../../lib/format.js';

const RANGES = ['7d', '30d', '90d'];
const PLAN_META = {
  annual: {
    label: 'Annual',
    term: '12 months',
    dot: 'bg-[#a78bfa]',
    bar: 'bg-gradient-to-r from-[#7c3aed] to-[#a78bfa]',
    seg: 'bg-[#a78bfa]',
  },
  quarterly: {
    label: 'Quarterly',
    term: '3 months',
    dot: 'bg-[#60a5fa]',
    bar: 'bg-gradient-to-r from-[#2563eb] to-[#60a5fa]',
    seg: 'bg-[#60a5fa]',
  },
  monthly: {
    label: 'Monthly',
    term: '1 month',
    dot: 'bg-[#22c55e]',
    bar: 'bg-gradient-to-r from-[#16a34a] to-[#22c55e]',
    seg: 'bg-[#22c55e]',
  },
};

export function RevenueByPlan({ data, dateRange, onDateRangeChange, loading, error, onRetry }) {
  const rows = [...(data || [])].sort((a, b) => (b.total_revenue || 0) - (a.total_revenue || 0));
  const totalRevenue = rows.reduce((sum, r) => sum + (r.total_revenue || 0), 0);
  const maxRevenue = Math.max(1, ...rows.map((r) => r.total_revenue || 0));

  return (
    <Panel
      title="Revenue by Plan Type"
      subtitle={`Membership sales · last ${dateRange}`}
      loading={loading && !data}
      error={error}
      onRetry={onRetry}
      className="h-full"
      action={
        <div className="flex rounded-[7px] bg-bg p-0.5">
          {RANGES.map((r) => (
            <button
              key={r}
              type="button"
              data-testid={`range-${r}`}
              onClick={() => onDateRangeChange(r)}
              className={`rounded-[5px] px-2.5 py-1 font-mono text-[11px] transition ${
                dateRange === r
                  ? 'bg-[#182133] font-semibold text-text shadow-[inset_0_0_0_1px_#2a374f]'
                  : 'text-muted hover:text-text'
              }`}
            >
              {r}
            </button>
          ))}
        </div>
      }
    >
      <div className="space-y-4" data-testid="revenue-by-plan">
        {rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted">No plan revenue in this window.</p>
        ) : (
          <>
            <div className="grid gap-4">
              {rows.map((row) => {
                const meta = PLAN_META[row.plan_type] || PLAN_META.monthly;
                const share =
                  totalRevenue > 0 ? Math.round((row.total_revenue / totalRevenue) * 100) : 0;
                const barWidth = Math.round(((row.total_revenue || 0) / maxRevenue) * 100);
                return (
                  <div key={row.plan_type}>
                    <div className="mb-2 flex items-baseline justify-between">
                      <span className="flex items-center gap-2 text-sm font-semibold text-text">
                        <i className={`inline-block h-2.5 w-2.5 rounded-[3px] ${meta.dot}`} />
                        {meta.label}
                        <small className="text-xs font-normal text-muted">
                          · {meta.term} · {formatNumber(row.payments)} sold
                        </small>
                      </span>
                      <span className="font-mono text-[15px] font-semibold text-text">
                        {formatCurrency(row.total_revenue)}
                        <small className="ml-1.5 text-xs font-medium text-muted">{share}%</small>
                      </span>
                    </div>
                    <div className="h-2.5 overflow-hidden rounded-full bg-[#111723] shadow-[inset_0_0_0_1px_#1f2a3d]">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${meta.bar}`}
                        style={{ width: `${barWidth}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-5 flex h-2 gap-0.5 overflow-hidden rounded-full">
              {rows.map((row) => {
                const meta = PLAN_META[row.plan_type] || PLAN_META.monthly;
                const pct = totalRevenue > 0 ? (row.total_revenue / totalRevenue) * 100 : 0;
                return (
                  <i
                    key={row.plan_type}
                    className={`block h-full ${meta.seg}`}
                    style={{ width: `${pct}%` }}
                  />
                );
              })}
            </div>

            <div className="flex items-center justify-between pt-1 text-xs text-muted">
              <span>Total plan revenue</span>
              <b className="font-mono text-sm font-semibold text-text">
                {formatCurrency(totalRevenue)}
              </b>
            </div>
          </>
        )}
      </div>
    </Panel>
  );
}
