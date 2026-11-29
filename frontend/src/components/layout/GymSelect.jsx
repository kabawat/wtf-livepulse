import { useStore } from '../../store/useStore.js';

export function GymSelect() {
  const gymsById = useStore((s) => s.gyms.byId);
  const gymOrder = useStore((s) => s.gyms.order);
  const selectedGymId = useStore((s) => s.selectedGymId);
  const setSelectedGymId = useStore((s) => s.setSelectedGymId);

  return (
    <div className="relative w-full sm:w-auto">
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
      >
        <path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z" />
        <circle cx="12" cy="10" r="2.5" />
      </svg>
      <select
        aria-label="Select Gym"
        data-testid="gym-select"
        value={selectedGymId || ''}
        onChange={(e) => setSelectedGymId(e.target.value)}
        className="w-full cursor-pointer appearance-none rounded-[10px] border border-line bg-card py-2.5 pl-9 pr-9 text-sm font-medium text-text transition hover:border-[#2a374f] focus:border-accent focus:outline-none focus:ring-3 focus:ring-accent/15 sm:w-auto sm:min-w-[300px]"
      >
        {gymOrder.length === 0 ? (
          <option value="">Loading gyms…</option>
        ) : (
          gymOrder.map((id) => {
            const gym = gymsById[id];
            if (!gym) return null;
            return (
              <option key={gym.id} value={gym.id}>
                {gym.name} ({gym.city})
              </option>
            );
          })
        )}
      </select>
      <span className="pointer-events-none absolute right-3.5 top-1/2 h-2 w-2 -translate-y-[65%] rotate-45 border-b-2 border-r-2 border-muted" />
    </div>
  );
}
