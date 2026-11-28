import { AnomalyTable } from '../components/anomalies/AnomalyTable.jsx';
import { useStore } from '../store/useStore.js';

export function Anomalies() {
  const fetchInitial = useStore((s) => s.fetchInitial);
  return <AnomalyTable onRetry={fetchInitial} />;
}
