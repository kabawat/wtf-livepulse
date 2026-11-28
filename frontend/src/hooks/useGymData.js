import { useEffect } from 'react';
import { useStore } from '../store/useStore.js';

export function useGymData() {
  const selectedGymId = useStore((s) => s.selectedGymId);
  const activeTab = useStore((s) => s.activeTab);
  const dateRange = useStore((s) => s.dateRange);
  const fetchGymLive = useStore((s) => s.fetchGymLive);
  const fetchGymAnalytics = useStore((s) => s.fetchGymAnalytics);
  const fetchCrossGym = useStore((s) => s.fetchCrossGym);

  useEffect(() => {
    if (!selectedGymId) return undefined;
    const ctrl = new AbortController();
    fetchGymLive(selectedGymId, ctrl.signal);
    return () => ctrl.abort();
  }, [selectedGymId, fetchGymLive]);

  useEffect(() => {
    if (activeTab !== 'analytics' || !selectedGymId) return undefined;
    const ctrl = new AbortController();
    fetchGymAnalytics(selectedGymId, dateRange, ctrl.signal);
    fetchCrossGym(ctrl.signal);
    return () => ctrl.abort();
  }, [activeTab, selectedGymId, dateRange, fetchGymAnalytics, fetchCrossGym]);
}
