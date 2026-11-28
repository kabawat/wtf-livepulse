import { useStore } from '../../store/useStore.js';

const SPEEDS = [1, 5, 10];

export function SimulatorPanel() {
  const sim = useStore((s) => s.sim);
  const simError = useStore((s) => s.errors.sim);
  const startSimulator = useStore((s) => s.startSimulator);
  const stopSimulator = useStore((s) => s.stopSimulator);
  const resetSimulator = useStore((s) => s.resetSimulator);

  const isRunning = sim.status === 'running';

  return (
    <div className="flex items-center gap-2 rounded-lg border border-line bg-bg/70 px-3 py-1.5">
      <span className="text-xs font-medium text-muted">Simulator</span>
      <button
        type="button"
        data-testid="sim-toggle"
        onClick={() => (isRunning ? stopSimulator() : startSimulator(sim.speed || 1))}
        className={`rounded px-2.5 py-1 text-xs font-semibold transition ${
          isRunning ? 'bg-warn/20 text-warn hover:bg-warn/30' : 'bg-accent text-bg hover:opacity-90'
        }`}
      >
        {isRunning ? 'Pause' : 'Start'}
      </button>
      <div className="flex items-center rounded border border-line bg-card p-0.5">
        {SPEEDS.map((sp) => (
          <button
            key={sp}
            type="button"
            data-testid={`sim-speed-${sp}`}
            onClick={() => startSimulator(sp)}
            className={`rounded px-2 py-0.5 font-mono text-xs transition ${
              sim.speed === sp && isRunning
                ? 'bg-accent text-bg font-semibold'
                : sim.speed === sp
                  ? 'bg-line text-text'
                  : 'text-muted hover:text-text'
            }`}
          >
            {sp}x
          </button>
        ))}
      </div>
      <button
        type="button"
        data-testid="sim-reset"
        onClick={resetSimulator}
        className="rounded border border-line px-2.5 py-1 text-xs font-medium text-muted hover:border-crit/50 hover:text-crit"
      >
        Reset
      </button>
      {simError && <span className="text-xs text-crit">{simError}</span>}
    </div>
  );
}
