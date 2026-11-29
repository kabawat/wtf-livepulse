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

  const totalOccPct =
    totalCapacity > 0 ? Math.min(100, Math.round((totalOccupancy / totalCapacity) * 1000) / 10) : 0;

  return (
    <div data-testid="summary-bar" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <div className="flex flex-col gap-2.5 rounded-[14px] border border-line bg-card bg-gradient-to-b from-white/[0.015] to-transparent px-5 py-4 transition hover:border-[#2a374f]">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-[#9aa6bd]">All Gyms Occupancy</span>
          <span className="grid h-[30px] w-[30px] place-items-center rounded-lg bg-accent/12 text-accent">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              className="h-4 w-4"
            >
              <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8" />
            </svg>
          </span>
        </div>
        <div className="font-mono text-[26px] font-semibold leading-tight text-text">
          {gymOrder.length > 0 ? (
            <>
              {formatNumber(totalOccupancy)}{' '}
              <small className="text-[15px] font-medium text-muted">
                / {formatNumber(totalCapacity)}
              </small>
            </>
          ) : (
            '—'
          )}
        </div>
        <div className="h-1 overflow-hidden rounded-full bg-line">
          <div
            className="h-full rounded-full bg-accent transition-all duration-300"
            style={{ width: `${totalOccPct}%` }}
          />
        </div>
      </div>

      <div className="flex flex-col gap-2.5 rounded-[14px] border border-line bg-card bg-gradient-to-b from-white/[0.015] to-transparent px-5 py-4 transition hover:border-[#2a374f]">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-[#9aa6bd]">All Gyms Revenue Today</span>
          <span className="grid h-[30px] w-[30px] place-items-center rounded-lg bg-[#60a5fa]/12 text-[#60a5fa]">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              className="h-4 w-4"
            >
              <path d="M6 3h12M6 8h12M6 13l8.5 8M6 13h3a5 5 0 0 0 0-10" />
            </svg>
          </span>
        </div>
        <div className="font-mono text-[26px] font-semibold leading-tight text-text">
          {gymOrder.length > 0 ? formatCurrency(totalRevenue) : '—'}
        </div>
        <div className="text-xs text-muted">Live across {gymOrder.length || 10} locations</div>
      </div>

      <div className="flex flex-col gap-2.5 rounded-[14px] border border-line bg-card bg-gradient-to-b from-white/[0.015] to-transparent px-5 py-4 transition hover:border-[#2a374f]">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-[#9aa6bd]">Active Anomalies</span>
          <span className="grid h-[30px] w-[30px] place-items-center rounded-lg bg-warn/12 text-warn">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              className="h-4 w-4"
            >
              <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
              <path d="M12 9v4M12 17h.01" />
            </svg>
          </span>
        </div>
        <div
          className={`font-mono text-[26px] font-semibold leading-tight ${
            activeAnomalies > 0 ? 'text-crit' : 'text-text'
          }`}
        >
          {formatNumber(activeAnomalies)}
        </div>
        <div className="text-xs">
          {activeAnomalies > 0 ? (
            <span className="font-semibold text-crit">● Attention required</span>
          ) : (
            <span className="font-semibold text-ok">● All systems normal</span>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-2.5 rounded-[14px] border border-line bg-card bg-gradient-to-b from-white/[0.015] to-transparent px-5 py-4 transition hover:border-[#2a374f]">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-[#9aa6bd]">Busiest Gym Now</span>
          <span className="grid h-[30px] w-[30px] place-items-center rounded-lg bg-accent/12 text-accent">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              className="h-4 w-4"
            >
              <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.4-.5-2-1-3-1-2.1-.2-4 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.2.4-2.3 1-3.2.2 1.6 1.3 2.7 2.5 2.7z" />
            </svg>
          </span>
        </div>
        {busiestGym ? (
          <>
            <button
              type="button"
              onClick={() => setSelectedGymId(busiestGym.id)}
              className="truncate text-left text-[22px] font-semibold leading-tight text-text transition hover:text-accent"
            >
              {busiestGym.name.replace('WTF Gyms — ', '')}
            </button>
            <div className="text-xs text-muted">
              <span className={`font-mono font-semibold ${occupancyColor(busiestPct)}`}>
                {busiestPct.toFixed(1)}%
              </span>{' '}
              of capacity
            </div>
          </>
        ) : (
          <div className="font-mono text-[22px] text-muted">—</div>
        )}
      </div>
    </div>
  );
}
