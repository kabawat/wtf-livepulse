import { OccupancyCard } from '../components/dashboard/OccupancyCard.jsx';
import { ActivityFeed } from '../components/dashboard/ActivityFeed.jsx';
import { RevenueCard } from '../components/dashboard/RevenueCard.jsx';
import { useStore } from '../store/useStore.js';

export function Dashboard() {
  const selectedGymId = useStore((s) => s.selectedGymId);
  const fetchInitial = useStore((s) => s.fetchInitial);
  const fetchGymLive = useStore((s) => s.fetchGymLive);

  const retryLive = () => {
    fetchInitial();
    if (selectedGymId) fetchGymLive(selectedGymId);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <OccupancyCard onRetry={retryLive} />
        <RevenueCard onRetry={retryLive} />
      </div>
      <ActivityFeed onRetry={fetchInitial} />
    </div>
  );
}
