import { AnomalyTable } from '../components/anomalies/AnomalyTable.jsx';
import { Panel } from '../components/common/Panel.jsx';
import { useStore } from '../store/useStore.js';

const RULES = [
  {
    title: 'Capacity breach',
    desc: 'Critical above 90%, auto-resolves below 85%',
    icon: (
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
      </svg>
    ),
  },
  {
    title: 'Revenue drop',
    desc: 'Below 70% of same weekday last week, resolves at 80%',
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        className="h-4 w-4"
      >
        <path d="m22 17-8.5-8.5-5 5L2 7" />
        <path d="M16 17h6v-6" />
      </svg>
    ),
  },
  {
    title: 'Zero check-ins',
    desc: 'No check-ins for 2h during operating hours',
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        className="h-4 w-4"
      >
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </svg>
    ),
  },
];

export function Anomalies() {
  const fetchInitial = useStore((s) => s.fetchInitial);
  const anomaliesById = useStore((s) => s.anomalies.byId);
  const anomalyOrder = useStore((s) => s.anomalies.order);
  const gymsById = useStore((s) => s.gyms.byId);
  const gymOrder = useStore((s) => s.gyms.order);

  const items = anomalyOrder.map((id) => anomaliesById[id]).filter(Boolean);
  const activeCount = items.filter((a) => !a.resolved).length;
  const resolvedCount = items.filter((a) => a.resolved).length;

  const gymLoads = gymOrder
    .map((id) => gymsById[id])
    .filter(Boolean)
    .map((g) => ({
      id: g.id,
      name: g.name.replace('WTF Gyms — ', ''),
      pct: g.capacity > 0 ? (g.current_occupancy / g.capacity) * 100 : 0,
    }))
    .sort((a, b) => b.pct - a.pct);

  return (
    <div className="space-y-5">
      {activeCount === 0 ? (
        <section className="flex items-center gap-4 rounded-[14px] border border-accent/25 bg-card bg-gradient-to-r from-accent/10 via-accent/[0.02] to-transparent px-6 py-5">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-accent/12 text-accent">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-5 w-5"
            >
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              <path d="m9 12 2 2 4-4" />
            </svg>
          </div>
          <div>
            <h2 className="text-base font-semibold text-text">All clear — no active anomalies</h2>
            <p className="mt-0.5 text-[13px] text-[#9aa6bd]">
              All {gymOrder.length || 10} gyms are within normal limits. {resolvedCount} alert
              {resolvedCount === 1 ? ' was' : 's were'} raised and resolved in the last 24 hours.
            </p>
          </div>
        </section>
      ) : (
        <section className="flex items-center gap-4 rounded-[14px] border border-crit/30 bg-card bg-gradient-to-r from-crit/10 via-crit/[0.02] to-transparent px-6 py-5">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-crit/12 text-crit">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              className="h-5 w-5"
            >
              <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
              <path d="M12 9v4M12 17h.01" />
            </svg>
          </div>
          <div>
            <h2 className="text-base font-semibold text-text">
              {activeCount} active {activeCount === 1 ? 'anomaly' : 'anomalies'} detected
            </h2>
            <p className="mt-0.5 text-[13px] text-[#9aa6bd]">
              Automated detector checks every 30 s. Critical alerts auto-resolve when metrics
              recover.
            </p>
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <AnomalyTable onRetry={fetchInitial} />

        <aside className="space-y-5">
          <Panel title="Detection Rules" subtitle="What triggers an alert">
            <div className="divide-y divide-dashed divide-line">
              {RULES.map((rule) => (
                <div
                  key={rule.title}
                  className="grid grid-cols-[32px_1fr_auto] items-center gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="grid h-8 w-8 place-items-center rounded-lg bg-[#111723] text-[#9aa6bd]">
                    {rule.icon}
                  </div>
                  <div>
                    <div className="text-[13px] font-semibold text-text">{rule.title}</div>
                    <div className="mt-0.5 text-[11px] text-muted">{rule.desc}</div>
                  </div>
                  <span className="relative h-[18px] w-8 shrink-0 rounded-full bg-accent">
                    <span className="absolute right-0.5 top-0.5 h-3.5 w-3.5 rounded-full bg-white" />
                  </span>
                </div>
              ))}
            </div>
          </Panel>

          <Panel title="Gym Load Right Now" subtitle="Bar fills toward the 85% critical limit">
            <div className="grid gap-2.5">
              {gymLoads.map((g) => {
                const barWidth = Math.min(100, Math.round((g.pct / 85) * 100));
                const barTone = g.pct >= 85 ? 'bg-crit' : g.pct >= 60 ? 'bg-warn' : 'bg-accent';
                return (
                  <div
                    key={g.id}
                    className="grid grid-cols-[1fr_90px_44px] items-center gap-2.5 text-xs"
                  >
                    <span className="truncate text-[#9aa6bd]">{g.name}</span>
                    <span className="h-[5px] overflow-hidden rounded-full bg-[#111723]">
                      <i
                        className={`block h-full rounded-full transition-all duration-300 ${barTone}`}
                        style={{ width: `${barWidth}%` }}
                      />
                    </span>
                    <span className="text-right font-mono text-[#9aa6bd]">{g.pct.toFixed(1)}%</span>
                  </div>
                );
              })}
            </div>
          </Panel>
        </aside>
      </div>
    </div>
  );
}
