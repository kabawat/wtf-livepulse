import { useStore } from '../store/useStore.js';
import { AnomalyTable } from '../components/AnomalyTable.jsx';

export function Anomalies() {
  const fetchInitial = useStore((s) => s.fetchInitial);
  return <AnomalyTable onRetry={fetchInitial} />;
}
