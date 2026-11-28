import { Panel } from '../common/Panel.jsx';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const HOURS = Array.from({ length: 24 }, (_, i) => i);

export function Heatmap({ data, loading, error, onRetry }) {
  const counts = new Map();
  let maxCount = 1;
  for (const row of data || []) {
    const key = `${row.day_of_week}:${row.hour_of_day}`;
    counts.set(key, row.checkin_count);
    if (row.checkin_count > maxCount) maxCount = row.checkin_count;
  }

  return (
    <Panel
      title="7-Day Peak Hours Heatmap"
      subtitle="Check-in density by weekday and hour (IST)"
      loading={loading && !data}
      error={error}
      onRetry={onRetry}
    >
      <div className="overflow-x-auto" data-testid="heatmap">
        <div className="min-w-[640px]">
          <div className="mb-1 grid grid-cols-[44px_repeat(24,minmax(0,1fr))] gap-1 text-center font-mono text-[10px] text-muted">
            <span />
            {HOURS.map((h) => (
              <span key={h}>{h % 3 === 0 ? String(h).padStart(2, '0') : ''}</span>
            ))}
          </div>
          {DAYS.map((day, dow) => (
            <div
              key={day}
              className="mb-1 grid grid-cols-[44px_repeat(24,minmax(0,1fr))] items-center gap-1"
            >
              <span className="font-mono text-xs text-muted">{day}</span>
              {HOURS.map((h) => {
                const count = counts.get(`${dow}:${h}`) || 0;
                const intensity = count > 0 ? Math.max(0.15, count / maxCount) : 0;
                return (
                  <div
                    key={h}
                    title={`${day} ${String(h).padStart(2, '0')}:00 — ${count} check-ins`}
                    className="h-6 rounded-sm border border-line/40"
                    style={{
                      backgroundColor:
                        count === 0 ? '#0D0D1A' : `rgba(20, 184, 166, ${intensity.toFixed(2)})`,
                    }}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </Panel>
  );
}
