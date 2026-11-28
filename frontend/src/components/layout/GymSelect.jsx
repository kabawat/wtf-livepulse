import { useStore } from '../../store/useStore.js';

export function GymSelect() {
  const gymsById = useStore((s) => s.gyms.byId);
  const gymOrder = useStore((s) => s.gyms.order);
  const selectedGymId = useStore((s) => s.selectedGymId);
  const setSelectedGymId = useStore((s) => s.setSelectedGymId);

  return (
    <select
      aria-label="Select Gym"
      data-testid="gym-select"
      value={selectedGymId || ''}
      onChange={(e) => setSelectedGymId(e.target.value)}
      className="rounded-lg border border-line bg-bg px-3 py-1.5 text-sm font-medium text-text focus:border-accent focus:outline-none"
    >
      {gymOrder.length === 0 ? (
        <option value="">Loading gyms…</option>
      ) : (
        gymOrder.map((id) => {
          const g = gymsById[id];
          if (!g) return null;
          return (
            <option key={g.id} value={g.id}>
              {g.name} ({g.city})
            </option>
          );
        })
      )}
    </select>
  );
}
