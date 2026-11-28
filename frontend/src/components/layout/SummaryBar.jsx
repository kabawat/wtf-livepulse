import { useStore } from '../../store/useStore.js';
import { formatCurrency, formatNumber, occupancyColor } from '../../lib/format.js';

export function SummaryBar() {
  const gymsById = useStore((s) => s.gyms.byId);
  const gymOrder = useStore((s) => s.gyms.order);
  const anomaliesById = useStore((s) => s.anomalies.byId);
  const anomalyOrder = useStore((s) => s.anomalies.order);
  const setSelectedGymId = useStore((s) => s.setSelectedGymId);

  let totalOccupancy = 0;
  let totalCapacity = 0;
  let totalRevenue = 0;
  let busiestGym = null;
  let busiestPct = -1;

  for (const id of gymOrder) {
    const g = gymsById[id];
    if (!g) continue;
    totalOccupancy += g.current_occupancy || 0;
    totalCapacity += g.capacity || 0;
    totalRevenue += g.today_revenue || 0;
    const pct = g.capacity > 0 ? (g.current_occupancy / g.capacity) * 100 : 0;
    if (pct > busiestPct) {
      busiestPct = pct;
      busiestGym = g;
    }
  }

  let activeAnomalies = 0;
  for (const id of anomalyOrder) {
    const a = anomaliesById[id];
    if (a && !a.resolved) activeAnomalies += 1;
  }

  return (
    <div
      data-testid="summary-bar"
      className="grid grid-cols-4 gap-4 rounded-xl border border-line bg-card/80 px-5 py-3"
    >
      <div>
        <div className="text-xs uppercase tracking-wider text-muted">All Gyms Occupancy</div>
        <div className="mt-1 font-mono text-xl font-semibold text-text">
          {gymOrder.length > 0
            ? `${formatNumber(totalOccupancy)} / ${formatNumber(totalCapacity)}`
            : '—'}
        </div>
      </div>
      <div>
        <div className="text-xs uppercase tracking-wider text-muted">
          All Gyms Today&apos;s Revenue
        </div>
        <div className="mt-1 font-mono text-xl font-semibold text-accent">
          {gymOrder.length > 0 ? formatCurrency(totalRevenue) : '—'}
        </div>
      </div>
      <div>
        <div className="text-xs uppercase tracking-wider text-muted">Active Anomalies</div>
        <div
          className={`mt-1 font-mono text-xl font-semibold ${
            activeAnomalies > 0 ? 'text-crit' : 'text-ok'
          }`}
        >
          {formatNumber(activeAnomalies)}
        </div>
      </div>
      <div>
        <div className="text-xs uppercase tracking-wider text-muted">Busiest Gym Now</div>
        {busiestGym ? (
          <button
            type="button"
            onClick={() => setSelectedGymId(busiestGym.id)}
            className="mt-1 flex items-center gap-2 text-left text-sm font-semibold text-text hover:text-accent"
          >
            <span className="truncate">{busiestGym.name.replace('WTF Gyms — ', '')}</span>
            <span className={`font-mono ${occupancyColor(busiestPct)}`}>
              ({busiestPct.toFixed(1)}%)
            </span>
          </button>
        ) : (
          <div className="mt-1 font-mono text-xl text-muted">—</div>
        )}
      </div>
    </div>
  );
}
