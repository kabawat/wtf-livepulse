import { Panel } from '../common/Panel.jsx';

const DAYS = [
  { dow: 1, label: 'Mon' },
  { dow: 2, label: 'Tue' },
  { dow: 3, label: 'Wed' },
  { dow: 4, label: 'Thu' },
  { dow: 5, label: 'Fri' },
  { dow: 6, label: 'Sat' },
  { dow: 0, label: 'Sun' },
];
const HOURS = Array.from({ length: 24 }, (_, i) => i);

function cellStyle(count, maxCount) {
  if (count === 0) {
    return {
      background: 'repeating-linear-gradient(135deg, #111723 0 4px, #0e131d 4px 8px)',
    };
  }
  const ratio = count / maxCount;
  if (ratio >= 0.8) {
    return {
      backgroundColor: '#22c55e',
      boxShadow: '0 0 12px -3px rgba(34, 197, 94, 0.35)',
    };
  }
  if (ratio >= 0.6) return { backgroundColor: 'rgba(34, 197, 94, 0.66)' };
  if (ratio >= 0.4) return { backgroundColor: 'rgba(34, 197, 94, 0.42)' };
  if (ratio >= 0.2) return { backgroundColor: 'rgba(34, 197, 94, 0.24)' };
  return { backgroundColor: 'rgba(34, 197, 94, 0.12)' };
}

export function Heatmap({ data, loading, error, onRetry }) {
  const counts = new Map();
  let maxCount = 1;
  let peakSlot = null;

  for (const row of data || []) {
    const key = `${row.day_of_week}:${row.hour_of_day}`;
    counts.set(key, row.checkin_count);
    if (row.checkin_count > maxCount || peakSlot === null) {
      if (row.checkin_count > 0 && (!peakSlot || row.checkin_count > peakSlot.count)) {
        const dayObj = DAYS.find((d) => d.dow === row.day_of_week);
        peakSlot = {
          label: `${dayObj?.label || ''} ${String(row.hour_of_day).padStart(2, '0')}:00`,
          count: row.checkin_count,
        };
      }
      if (row.checkin_count > maxCount) maxCount = row.checkin_count;
    }
  }

  return (
    <Panel
      title="Peak Hours · Last 7 Days"
      subtitle="Check-ins by weekday and hour (IST). Hover a cell for the count."
      loading={loading && !data}
      error={error}
      onRetry={onRetry}
    >
      <div className="overflow-x-auto" data-testid="heatmap">
        <div className="min-w-[720px]">
          <div className="mb-1.5 grid grid-cols-[40px_repeat(24,minmax(22px,1fr))] gap-1 font-mono text-[10px] font-medium text-muted">
            <span />
            {HOURS.map((h) => (
              <span key={h}>{h % 3 === 0 ? String(h).padStart(2, '0') : ''}</span>
            ))}
          </div>
          <div className="grid gap-1">
            {DAYS.map(({ dow, label }) => (
              <div
                key={label}
                className="grid grid-cols-[40px_repeat(24,minmax(22px,1fr))] items-center gap-1"
              >
                <span className="text-[11px] font-medium text-[#9aa6bd]">{label}</span>
                {HOURS.map((h) => {
                  const count = counts.get(`${dow}:${h}`) || 0;
                  return (
                    <div
                      key={h}
                      title={`${label} ${String(h).padStart(2, '0')}:00 · ${count} check-ins`}
                      className="h-[26px] rounded-[5px] transition-transform duration-100 hover:z-10 hover:scale-110 hover:ring-2 hover:ring-text"
                      style={cellStyle(count, maxCount)}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {peakSlot && (
            <span className="rounded-full border border-line bg-[#111723] px-2.5 py-1 text-xs text-[#9aa6bd]">
              Peak slot <b className="font-mono text-text">{peakSlot.label}</b> ({peakSlot.count})
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 text-[11px] text-muted">
          <span>Closed</span>
          <i
            className="inline-block h-2.5 w-4 rounded-[3px]"
            style={{
              background: 'repeating-linear-gradient(135deg, #111723 0 4px, #0e131d 4px 8px)',
            }}
          />
          <span className="ml-2">Low</span>
          <i className="inline-block h-2.5 w-4 rounded-[3px] bg-[#22c55e]/12" />
          <i className="inline-block h-2.5 w-4 rounded-[3px] bg-[#22c55e]/25" />
          <i className="inline-block h-2.5 w-4 rounded-[3px] bg-[#22c55e]/45" />
          <i className="inline-block h-2.5 w-4 rounded-[3px] bg-[#22c55e]/66" />
          <i className="inline-block h-2.5 w-4 rounded-[3px] bg-[#22c55e]" />
          <span>High</span>
        </div>
      </div>
    </Panel>
  );
}
