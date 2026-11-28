import { useStore } from '../../store/useStore.js';
import { Panel } from '../common/Panel.jsx';
import { KpiNumber } from '../common/KpiNumber.jsx';
import { LiveDot } from '../common/LiveDot.jsx';
import { formatNumber, formatPct, occupancyBgColor, occupancyColor } from '../../lib/format.js';

export function OccupancyCard({ onRetry }) {
  const wsStatus = useStore((s) => s.ws.status);
  const loading = useStore((s) => s.loading.gyms || (s.loading.live && !live));
  const error = useStore((s) => s.errors.gyms || s.errors.live);
  const live = useStore((s) => (s.selectedGymId ? s.live.byGym[s.selectedGymId] : null));
  const gym = useStore((s) => (s.selectedGymId ? s.gyms.byId[s.selectedGymId] : null));

  const occupancy = gym?.current_occupancy ?? live?.current_occupancy ?? null;
  const capacity = gym?.capacity ?? live?.capacity ?? null;
  const pct =
    occupancy !== null && capacity > 0 ? Math.round((occupancy * 1000) / capacity) / 10 : null;

  return (
    <Panel
      title="Live Occupancy"
      subtitle={gym ? `${gym.name} · Capacity ${formatNumber(capacity)}` : 'Select a gym'}
      action={<LiveDot status={wsStatus} />}
      loading={loading && !gym}
      error={error && !gym ? error : null}
      onRetry={onRetry}
    >
      <div className="flex items-baseline justify-between gap-4" data-testid="occupancy-card">
        <div className="flex items-baseline gap-2">
          <KpiNumber value={occupancy} formatter={formatNumber} className={occupancyColor(pct)} />
          <span className="text-sm text-muted">members</span>
        </div>
        <div
          data-testid="occupancy-pct"
          className={`font-mono text-2xl font-bold ${occupancyColor(pct)}`}
        >
          {formatPct(pct)}
        </div>
      </div>
      <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-bg">
        <div
          className={`h-full transition-all duration-300 ${occupancyBgColor(pct)}`}
          style={{ width: `${Math.min(100, Math.max(0, pct || 0))}%` }}
        />
      </div>
      <div className="mt-2 flex justify-between text-xs text-muted">
        <span>0%</span>
        <span>60% (warn)</span>
        <span>85% (crit)</span>
        <span>100%</span>
      </div>
    </Panel>
  );
}
