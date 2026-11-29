import { useEffect, useRef, useState } from 'react';
import { useStore } from '../../store/useStore.js';
import { Panel } from '../common/Panel.jsx';
import { formatCurrency, formatTime } from '../../lib/format.js';

const FILTERS = [
  { id: 'ALL', label: 'All' },
  { id: 'CHECKIN', label: 'Check-ins' },
  { id: 'CHECKOUT', label: 'Check-outs' },
  { id: 'PAYMENT', label: 'Payments' },
];

const AVATAR_BG = [
  'bg-[#1e3a5f]',
  'bg-[#3b2a5c]',
  'bg-[#4a2e2a]',
  'bg-[#1f4a3a]',
  'bg-[#4a3a1f]',
  'bg-[#2a3a5c]',
  'bg-[#4a2a45]',
  'bg-[#1f3f4a]',
];

function getInitials(name) {
  if (!name) return '—';
  const parts = name.trim().split(/\s+/);
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
}

function getAvatarColor(name) {
  if (!name) return AVATAR_BG[0];
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) hash = (hash + name.charCodeAt(i)) % AVATAR_BG.length;
  return AVATAR_BG[hash];
}

export function ActivityFeed({ onRetry }) {
  const feed = useStore((s) => s.feed);
  const loading = useStore((s) => s.loading.events);
  const error = useStore((s) => s.errors.events);
  const [filter, setFilter] = useState('ALL');
  const listRef = useRef(null);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = 0;
    }
  }, [feed]);

  const visible = filter === 'ALL' ? feed : feed.filter((ev) => ev.type === filter);

  return (
    <Panel
      title="Live Activity Feed"
      subtitle="Last 20 events across all gyms"
      action={
        <div className="flex items-center gap-1.5">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                filter === f.id
                  ? 'border-text bg-text text-bg'
                  : 'border-line text-[#9aa6bd] hover:border-[#2a374f] hover:text-text'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      }
      loading={loading && feed.length === 0}
      error={error && feed.length === 0 ? error : null}
      onRetry={onRetry}
    >
      {visible.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted">No recent activity yet.</p>
      ) : (
        <ul
          ref={listRef}
          data-testid="activity-feed"
          className="max-h-[420px] divide-y divide-line/60 overflow-y-auto"
        >
          {visible.map((ev, idx) => {
            const gymShort = (ev.gym_name || '—').replace('WTF Gyms — ', '');
            return (
              <li
                key={`${ev.type}-${ev.gym_id}-${ev.member_name}-${ev.timestamp}-${idx}`}
                className="grid grid-cols-[36px_1fr_auto_auto] items-center gap-3.5 px-1 py-3 transition hover:bg-[#182133]/70"
              >
                <div
                  className={`grid h-9 w-9 place-items-center rounded-full text-xs font-semibold text-text ${getAvatarColor(ev.member_name)}`}
                >
                  {getInitials(ev.member_name)}
                </div>
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-text">
                    {ev.member_name || '—'}
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-muted">
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      className="h-3 w-3 shrink-0"
                    >
                      <path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z" />
                    </svg>
                    <span className="truncate">{gymShort}</span>
                  </div>
                </div>
                {ev.type === 'PAYMENT' ? (
                  <span className="inline-flex items-center gap-1 rounded-md bg-[#60a5fa]/12 px-2.5 py-1 font-mono text-[11px] font-semibold text-[#60a5fa]">
                    ₹ Payment · {formatCurrency(ev.amount).replace('₹', '')}
                  </span>
                ) : ev.type === 'CHECKOUT' ? (
                  <span className="inline-flex items-center gap-1 rounded-md bg-[#9aa6bd]/10 px-2.5 py-1 text-[11px] font-semibold text-[#9aa6bd]">
                    ← Check-out
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-md bg-ok/12 px-2.5 py-1 text-[11px] font-semibold text-ok">
                    → Check-in
                  </span>
                )}
                <span className="min-w-[74px] text-right font-mono text-xs text-muted">
                  {formatTime(ev.timestamp)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <div className="mt-3 flex items-center justify-between border-t border-line pt-3 text-xs text-muted">
        <span>
          Showing {visible.length} of {feed.length} events
        </span>
        <span>Times in IST</span>
      </div>
    </Panel>
  );
}
