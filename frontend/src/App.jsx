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
  { id: 'dashboard', label: 'Live Dashboard' },
  { id: 'analytics', label: 'Analytics' },
  { id: 'anomalies', label: 'Anomalies' },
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

  return (
    <div className="min-h-screen bg-bg text-text">
      <header className="sticky top-0 z-30 border-b border-line bg-card/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-6 py-3">
          <div className="flex items-center gap-6">
            <h1 className="text-lg font-bold tracking-wide">
              WTF <span className="text-accent">LivePulse</span>
            </h1>
            <GymSelect />
            <nav className="flex items-center gap-1" aria-label="Primary">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  data-testid={`tab-${t.id}`}
                  onClick={() => setActiveTab(t.id)}
                  className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                    activeTab === t.id
                      ? 'bg-accent/15 text-accent'
                      : 'text-muted hover:bg-bg/60 hover:text-text'
                  }`}
                >
                  <span>{t.label}</span>
                  {t.id === 'anomalies' && <Badge count={unreadCount} />}
                </button>
              ))}
            </nav>
          </div>
          <div className="flex items-center gap-4">
            <LiveDot status={wsStatus} />
            <SimulatorPanel />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] space-y-6 px-6 py-6">
        <SummaryBar />
        {activeTab === 'dashboard' && <Dashboard />}
        {activeTab === 'analytics' && <Analytics />}
        {activeTab === 'anomalies' && <Anomalies />}
      </main>

      <Toasts />
    </div>
  );
}
