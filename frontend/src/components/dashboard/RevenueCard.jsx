import { useStore } from '../../store/useStore.js';
import { Panel } from '../common/Panel.jsx';
import { KpiNumber } from '../common/KpiNumber.jsx';
import { formatCurrency, formatTime } from '../../lib/format.js';

export function RevenueCard({ onRetry }) {
  const gym = useStore((s) => (s.selectedGymId ? s.gyms.byId[s.selectedGymId] : null));
  const live = useStore((s) => (s.selectedGymId ? s.live.byGym[s.selectedGymId] : null));
  const feed = useStore((s) => s.feed);
  const loading = useStore((s) => s.loading.gyms || (s.loading.live && !live));
  const error = useStore((s) => s.errors.gyms || s.errors.live);

  const revenue = live?.today_revenue ?? gym?.today_revenue ?? null;
  const recentPayments = [
    ...feed.filter((ev) => ev.gym_id === gym?.id && ev.type === 'PAYMENT'),
    ...(live?.recent_events || []).filter((ev) => ev.type === 'PAYMENT'),
  ];
  const latestPayment = recentPayments[0] || null;

  return (
    <Panel
      title="Today's Revenue"
      subtitle={gym ? `${gym.city} · Membership collections` : 'Select a gym'}
      action={
        <span className="inline-flex items-center gap-1.5 rounded-md bg-[#60a5fa]/12 px-2.5 py-1 text-[11px] font-semibold text-[#60a5fa]">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            className="h-3 w-3"
          >
            <path d="M20 6 9 17l-5-5" />
          </svg>
          Auto-settling
        </span>
      }
      loading={loading && !gym}
      error={error && !gym ? error : null}
      onRetry={onRetry}
    >
      <div className="flex items-baseline gap-3" data-testid="revenue-card">
        <KpiNumber
          value={revenue}
          formatter={formatCurrency}
          className="text-[44px] leading-none text-text"
        />
      </div>
      <p className="mt-3 text-xs text-[#9aa6bd]">
        Updates in real time as membership payments settle.
      </p>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-[#111723] px-3.5 py-2.5 text-xs">
        <span className="text-muted">Latest settlement</span>
        {latestPayment ? (
          <span className="font-mono font-medium text-text">
            {formatCurrency(latestPayment.amount)} · {formatTime(latestPayment.timestamp)}
          </span>
        ) : (
          <span className="text-muted">No recent settlements in feed</span>
        )}
      </div>
    </Panel>
  );
}
