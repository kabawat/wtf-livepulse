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
      subtitle={gym ? `${gym.city} · Membership collections today` : 'Select a gym'}
      loading={loading && !gym}
      error={error && !gym ? error : null}
      onRetry={onRetry}
    >
      <div className="flex items-baseline gap-3" data-testid="revenue-card">
        <KpiNumber value={revenue} formatter={formatCurrency} className="text-accent" />
      </div>
      <p className="mt-4 text-xs text-muted">
        Updates automatically in real time as membership payments settle.
      </p>
    </Panel>
  );
}
