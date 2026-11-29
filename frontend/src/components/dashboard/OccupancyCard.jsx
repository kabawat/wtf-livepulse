import { useStore } from '../../store/useStore.js';
import { Panel } from '../common/Panel.jsx';
import { KpiNumber } from '../common/KpiNumber.jsx';
import { formatNumber, formatPct, occupancyBgColor, occupancyColor } from '../../lib/format.js';

function statusMeta(pct) {
  if (pct == null) return { label: 'Loading', chip: 'bg-line text-muted', dot: 'bg-muted' };
  if (pct > 85) return { label: 'Critical', chip: 'bg-crit/12 text-crit', dot: 'bg-crit' };
  if (pct >= 60) return { label: 'Moderate', chip: 'bg-warn/12 text-warn', dot: 'bg-warn' };
  return { label: 'Comfortable', chip: 'bg-ok/12 text-ok', dot: 'bg-ok' };
}

export function OccupancyCard({ onRetry }) {
  const live = useStore((s) => (s.selectedGymId ? s.live.byGym[s.selectedGymId] : null));
  const gym = useStore((s) => (s.selectedGymId ? s.gyms.byId[s.selectedGymId] : null));
  const loading = useStore((s) => s.loading.gyms || (s.loading.live && !live));
  const error = useStore((s) => s.errors.gyms || s.errors.live);

  const occupancy = gym?.current_occupancy ?? live?.current_occupancy ?? null;
  const capacity = gym?.capacity ?? live?.capacity ?? null;
  const pct =
    occupancy !== null && capacity > 0 ? Math.round((occupancy * 1000) / capacity) / 10 : null;
  const status = statusMeta(pct);
  const shortName = gym?.name ? gym.name.replace('WTF Gyms — ', '') : '';

  return (
    <Panel
      title="Live Occupancy"
      subtitle={gym ? `${shortName} · Capacity ${formatNumber(capacity)}` : 'Select a gym'}
      action={
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${status.chip}`}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${status.dot}`} />
          {status.label}
        </span>
      }
      loading={loading && !gym}
      error={error && !gym ? error : null}
      onRetry={onRetry}
    >
      <div className="mb-4 flex items-end justify-between gap-4" data-testid="occupancy-card">
        <div className="flex items-baseline gap-2">
          <KpiNumber
            value={occupancy}
            formatter={formatNumber}
            className="text-[44px] leading-none text-text"
          />
          <span className="text-sm font-medium text-[#9aa6bd]">members inside</span>
        </div>
        <div
          data-testid="occupancy-pct"
          className={`font-mono text-[22px] font-semibold ${occupancyColor(pct)}`}
        >
          {formatPct(pct)}
        </div>
      </div>

      <div className="relative pt-1">
        <div
          className="relative h-3 overflow-hidden rounded-full shadow-[inset_0_0_0_1px_#1f2a3d]"
          style={{
            background:
              'linear-gradient(90deg, rgba(34,197,94,0.10) 0 60%, rgba(245,158,11,0.12) 60% 85%, rgba(239,68,68,0.14) 85% 100%)',
          }}
        >
          <div
            className={`h-full rounded-full transition-all duration-300 ${occupancyBgColor(pct)}`}
            style={{ width: `${Math.min(100, Math.max(0, pct || 0))}%` }}
          />
        </div>
        <div className="absolute left-[60%] top-0 h-5 w-0.5 bg-[#2a374f]" />
        <div className="absolute left-[85%] top-0 h-5 w-0.5 bg-[#2a374f]" />
      </div>

      <div className="relative mt-2 h-4 text-[11px] text-muted">
        <span className="absolute left-0">0</span>
        <span className="absolute left-[60%] -translate-x-1/2 whitespace-nowrap text-warn">
          60% warn
        </span>
        <span className="absolute left-[85%] -translate-x-1/2 whitespace-nowrap text-crit">
          85% crit
        </span>
        <span className="absolute right-0">
          {capacity != null ? formatNumber(capacity) : '100%'}
        </span>
      </div>
    </Panel>
  );
}
