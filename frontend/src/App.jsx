import { SimulatorPanel } from './components/layout/SimulatorPanel.jsx';
import { useWebSocket } from './hooks/useWebSocket.js';
import { SummaryBar } from './components/layout/SummaryBar.jsx';
import { useGymData } from './hooks/useGymData.js';
import { useEffect } from 'react';
import { GymSelect } from './components/layout/GymSelect.jsx';
import { Dashboard } from './pages/Dashboard.jsx';
import { Analytics } from './pages/Analytics.jsx';
import { Anomalies } from './pages/Anomalies.jsx';
import { useStore } from './store/useStore.js';
import { LiveDot } from './components/common/LiveDot.jsx';
import { Toasts } from './components/layout/Toasts.jsx';
import { Badge } from './components/common/Badge.jsx';

const TABS = [
  {
    id: 'dashboard',
    label: 'Live Dashboard',
    subtitle: 'Real-time occupancy, revenue and member activity across all locations.',
  },
  {
    id: 'analytics',
    label: 'Analytics',
    subtitle: 'Peak-hour heatmap, membership revenue mix and churn risk insights.',
  },
  {
    id: 'anomalies',
    label: 'Anomalies',
    subtitle: 'Automated capacity, inactivity and revenue anomaly monitoring.',
  },
];

export default function App() {
  const fetchInitial = useStore((s) => s.fetchInitial);
  useEffect(() => {
    const ctrl = new AbortController();
    fetchInitial(ctrl.signal);
    return () => ctrl.abort();
  }, [fetchInitial]);

  useWebSocket();
  useGymData();

  const anomaliesById = useStore((s) => s.anomalies.byId);
  const setActiveTab = useStore((s) => s.setActiveTab);
  const anomalyOrder = useStore((s) => s.anomalies.order);
  const activeTab = useStore((s) => s.activeTab);
  const wsStatus = useStore((s) => s.ws.status);

  let unreadCount = 0;
  for (const id of anomalyOrder) {
    const a = anomaliesById[id];
    if (a && !a.resolved && !a.dismissed) unreadCount += 1;
  }

  const currentTab = TABS.find((tab) => tab.id === activeTab) || TABS[0];

  return (
    <div className="min-h-screen text-text">
      <header className="sticky top-0 z-30 border-b border-line bg-[#0b0f17]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:gap-6 sm:px-7">
          <div className="flex flex-wrap items-center gap-3 sm:gap-6">
            <div className="flex items-center gap-2.5 whitespace-nowrap text-base font-bold">
              <div className="grid h-[30px] w-[30px] place-items-center rounded-lg bg-gradient-to-br from-[#22c55e] to-[#15803d] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08),0_6px_20px_-6px_rgba(34,197,94,0.35)]">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#052e14"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="h-[18px] w-[18px]"
                >
                  <polyline points="2 12 6 12 9 4 15 20 18 12 22 12" />
                </svg>
              </div>
              <span>
                WTF <span className="text-accent">LivePulse</span>
              </span>
            </div>

            <nav className="flex flex-wrap items-center gap-1" aria-label="Primary">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  data-testid={`tab-${t.id}`}
                  onClick={() => setActiveTab(t.id)}
                  className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                    activeTab === t.id
                      ? 'bg-card text-text shadow-[inset_0_0_0_1px_#1f2a3d]'
                      : 'text-[#9aa6bd] hover:bg-[#111723] hover:text-text'
                  }`}
                >
                  <span>{t.label}</span>
                  {t.id === 'anomalies' && <Badge count={unreadCount} />}
                </button>
              ))}
            </nav>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <LiveDot status={wsStatus} />
            <SimulatorPanel />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1400px] space-y-5 px-4 py-5 sm:px-7 sm:py-7">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[22px] font-semibold tracking-tight text-text">
              {currentTab.label}
            </h1>
            <p className="mt-1 text-sm text-[#9aa6bd]">{currentTab.subtitle}</p>
          </div>
          <GymSelect />
        </div>

        <SummaryBar />
        {activeTab === 'dashboard' && <Dashboard />}
        {activeTab === 'analytics' && <Analytics />}
        {activeTab === 'anomalies' && <Anomalies />}
      </main>

      <Toasts />
    </div>
  );
}
