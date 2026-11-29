import { useStore } from '../store/useStore.js';
import { Heatmap } from '../components/analytics/Heatmap.jsx';
import { RevenueByPlan } from '../components/analytics/RevenueByPlan.jsx';
import { RatioDonut } from '../components/analytics/RatioDonut.jsx';
import { ChurnTable } from '../components/analytics/ChurnTable.jsx';
import { CrossGymChart } from '../components/analytics/CrossGymChart.jsx';

export function Analytics() {
  const fetchGymAnalytics = useStore((s) => s.fetchGymAnalytics);
  const loadingAnalytics = useStore((s) => s.loading.analytics);
  const errorAnalytics = useStore((s) => s.errors.analytics);
  const selectedGymId = useStore((s) => s.selectedGymId);
  const fetchCrossGym = useStore((s) => s.fetchCrossGym);
  const setDateRange = useStore((s) => s.setDateRange);
  const loadingCross = useStore((s) => s.loading.crossGym);
  const errorCross = useStore((s) => s.errors.crossGym);
  const dateRange = useStore((s) => s.dateRange);
  const analytics = useStore((s) =>
    s.selectedGymId ? s.analytics[`${s.selectedGymId}:${s.dateRange}`] : null,
  );
  const crossGym = useStore((s) => s.crossGym);

  const retryAnalytics = () => {
    if (selectedGymId) fetchGymAnalytics(selectedGymId, dateRange);
  };

  return (
    <div className="space-y-5">
      <Heatmap
        data={analytics?.heatmap}
        loading={loadingAnalytics}
        error={errorAnalytics}
        onRetry={retryAnalytics}
      />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <RevenueByPlan
            data={analytics?.revenue_by_plan}
            dateRange={dateRange}
            onDateRangeChange={setDateRange}
            loading={loadingAnalytics}
            error={errorAnalytics}
            onRetry={retryAnalytics}
          />
        </div>
        <div className="lg:col-span-5">
          <RatioDonut
            data={analytics?.new_vs_renewal}
            loading={loadingAnalytics}
            error={errorAnalytics}
            onRetry={retryAnalytics}
          />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <ChurnTable
            data={analytics?.churn_risk}
            loading={loadingAnalytics}
            error={errorAnalytics}
            onRetry={retryAnalytics}
          />
        </div>
        <div className="lg:col-span-5">
          <CrossGymChart
            data={crossGym}
            loading={loadingCross}
            error={errorCross}
            onRetry={fetchCrossGym}
          />
        </div>
      </div>
    </div>
  );
}
