import { useStore } from '../../store/useStore.js';
import { Panel } from '../common/Panel.jsx';
import { KpiNumber } from '../common/KpiNumber.jsx';
import { formatCurrency } from '../../lib/format.js';

export function RevenueCard({ onRetry }) {
  const gym = useStore((s) => (s.selectedGymId ? s.gyms.byId[s.selectedGymId] : null));
  const live = useStore((s) => (s.selectedGymId ? s.live.byGym[s.selectedGymId] : null));
  const loading = useStore((s) => s.loading.gyms || (s.loading.live && !live));
  const error = useStore((s) => s.errors.gyms || s.errors.live);

  const revenue = gym?.today_revenue ?? live?.today_revenue ?? null;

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
      <svg className="mt-4 block h-14 w-full" viewBox="0 0 400 64" preserveAspectRatio="none">
        <defs>
          <linearGradient id="revSparkGrad" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#22c55e" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#22c55e" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path
          d="M0 58 L30 56 L60 52 L90 53 L120 46 L150 44 L180 38 L210 40 L240 30 L270 27 L300 22 L330 18 L360 14 L400 8 L400 64 L0 64 Z"
          fill="url(#revSparkGrad)"
        />
        <path
          d="M0 58 L30 56 L60 52 L90 53 L120 46 L150 44 L180 38 L210 40 L240 30 L270 27 L300 22 L330 18 L360 14 L400 8"
          fill="none"
          stroke="#22c55e"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        />
        <circle cx="397" cy="8" r="3.5" fill="#22c55e" />
      </svg>
    </Panel>
  );
}
