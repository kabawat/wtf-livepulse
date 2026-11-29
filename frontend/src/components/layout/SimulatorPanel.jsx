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
    <div className="flex flex-wrap items-center gap-2 rounded-[10px] border border-line bg-[#111723] py-1 pl-3 pr-1">
      <span className="text-xs font-medium text-muted">Simulator</span>
      <div className="flex items-center rounded-[7px] bg-bg p-0.5">
        {SPEEDS.map((sp) => (
          <button
            key={sp}
            type="button"
            data-testid={`sim-speed-${sp}`}
            onClick={() => startSimulator(sp)}
            className={`rounded-[5px] px-2 py-0.5 font-mono text-xs transition ${
              sim.speed === sp
                ? 'bg-[#182133] text-text shadow-[inset_0_0_0_1px_#2a374f]'
                : 'text-muted hover:text-text'
            }`}
          >
            {sp}x
          </button>
        ))}
      </div>
      <button
        type="button"
        data-testid="sim-toggle"
        onClick={() => (isRunning ? stopSimulator() : startSimulator(sim.speed || 1))}
        className={`inline-flex items-center gap-1.5 rounded-[7px] px-3 py-1.5 text-xs font-semibold transition ${
          isRunning
            ? 'bg-warn/20 text-warn hover:bg-warn/30'
            : 'bg-accent text-[#052e14] hover:brightness-110'
        }`}
      >
        {isRunning ? (
          <svg viewBox="0 0 24 24" fill="currentColor" className="h-3 w-3">
            <rect x="6" y="4" width="4" height="16" rx="1" />
            <rect x="14" y="4" width="4" height="16" rx="1" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" fill="currentColor" className="h-3 w-3">
            <path d="M7 4v16l13-8z" />
          </svg>
        )}
        <span>{isRunning ? 'Pause' : 'Start'}</span>
      </button>
      <button
        type="button"
        data-testid="sim-reset"
        onClick={resetSimulator}
        className="inline-flex items-center gap-1.5 rounded-[7px] px-2.5 py-1.5 text-xs font-medium text-[#9aa6bd] transition hover:bg-card hover:text-text"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          className="h-3 w-3"
        >
          <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
          <path d="M3 3v5h5" />
        </svg>
        <span>Reset</span>
      </button>
      {simError && <span className="pr-2 text-xs text-crit">{simError}</span>}
    </div>
  );
}
