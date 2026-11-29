import { create } from 'zustand';
import { api } from '../lib/api.js';

function toIndexedMap(items) {
  const byId = {};
  const order = [];
  for (const item of items) {
    byId[item.id] = item;
    order.push(item.id);
  }
  return { byId, order };
}

function patchGymState(state, gymId, gymPatch, livePatch) {
  const gym = state.gyms.byId[gymId];
  const liveGym = state.live.byGym[gymId];
  return {
    gyms: gym
      ? { ...state.gyms, byId: { ...state.gyms.byId, [gymId]: { ...gym, ...gymPatch } } }
      : state.gyms,
    live: liveGym
      ? { byGym: { ...state.live.byGym, [gymId]: { ...liveGym, ...livePatch } } }
      : state.live,
  };
}

async function fetchPanel(set, key, path, signal, fallbackError, applyData) {
  set((s) => ({
    loading: { ...s.loading, [key]: true },
    errors: { ...s.errors, [key]: null },
  }));
  try {
    const payload = await api(path, { signal });
    if (signal?.aborted) return;
    set((s) => ({ ...applyData(s, payload), loading: { ...s.loading, [key]: false } }));
  } catch (err) {
    if (err.name === 'AbortError') return;
    set((s) => ({
      loading: { ...s.loading, [key]: false },
      errors: { ...s.errors, [key]: err.message || fallbackError },
    }));
  }
}

export const useStore = create((set, get) => ({
  gyms: { byId: {}, order: [] },
  selectedGymId: null,
  activeTab: 'dashboard',
  dateRange: '30d',
  feed: [],
  anomalies: { byId: {}, order: [] },
  ws: { status: 'connecting' },
  sim: { status: 'paused', speed: 1 },
  live: { byGym: {} },
  wsSeqByGym: {},
  analytics: {},
  crossGym: [],
  toasts: [],
  loading: {
    gyms: true,
    live: false,
    analytics: false,
    crossGym: false,
    anomalies: true,
    events: true,
  },
  errors: {
    gyms: null,
    live: null,
    analytics: null,
    crossGym: null,
    anomalies: null,
    events: null,
    sim: null,
  },

  setActiveTab: (activeTab) => set({ activeTab }),
  setSelectedGymId: (selectedGymId) => set({ selectedGymId }),
  setDateRange: (dateRange) => set({ dateRange }),
  setWsStatus: (status) => set({ ws: { status } }),
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  fetchInitial: async (signal) => {
    set((s) => ({
      loading: { ...s.loading, gyms: true, anomalies: true, events: true },
      errors: { ...s.errors, gyms: null, anomalies: null, events: null },
    }));

    const [gymsRes, anomaliesRes, eventsRes, simRes] = await Promise.allSettled([
      api('/api/gyms', { signal }),
      api('/api/anomalies?include_resolved=true', { signal }),
      api('/api/events?limit=20', { signal }),
      api('/api/simulator', { signal }),
    ]);

    if (signal?.aborted) return;

    set((s) => {
      const next = {
        loading: { ...s.loading, gyms: false, anomalies: false, events: false },
        errors: { ...s.errors },
      };

      if (gymsRes.status === 'fulfilled') {
        next.gyms = toIndexedMap(gymsRes.value);
        next.errors.gyms = null;
        if (!s.selectedGymId || !next.gyms.byId[s.selectedGymId]) {
          next.selectedGymId = next.gyms.order[0] ?? null;
        }
      } else if (gymsRes.reason?.name !== 'AbortError') {
        next.errors.gyms = gymsRes.reason?.message || 'Failed to load gyms';
      }

      if (anomaliesRes.status === 'fulfilled') {
        next.anomalies = toIndexedMap(anomaliesRes.value);
        next.errors.anomalies = null;
      } else if (anomaliesRes.reason?.name !== 'AbortError') {
        next.errors.anomalies = anomaliesRes.reason?.message || 'Failed to load anomalies';
      }

      if (eventsRes.status === 'fulfilled') {
        next.feed = eventsRes.value.slice(0, 20);
        next.errors.events = null;
      } else if (eventsRes.reason?.name !== 'AbortError') {
        next.errors.events = eventsRes.reason?.message || 'Failed to load activity feed';
      }

      if (simRes.status === 'fulfilled') {
        next.sim = simRes.value;
      }

      return next;
    });
  },

  fetchGymLive: (gymId, signal) => {
    if (!gymId) return;
    const startSeq = get().wsSeqByGym[gymId] || 0;
    return fetchPanel(
      set,
      'live',
      `/api/gyms/${gymId}/live`,
      signal,
      'Failed to load live snapshot',
      (s, snapshot) => {
        const wsAdvanced = (s.wsSeqByGym[gymId] || 0) > startSeq;
        const existingGym = s.gyms.byId[gymId];
        const existingLive = s.live.byGym[gymId];
        const mergedSnapshot =
          wsAdvanced && existingLive
            ? {
                ...snapshot,
                current_occupancy: existingLive.current_occupancy,
                capacity_pct: existingLive.capacity_pct,
                today_revenue: existingLive.today_revenue,
              }
            : snapshot;
        const nextGyms =
          !wsAdvanced && existingGym
            ? {
                ...s.gyms,
                byId: {
                  ...s.gyms.byId,
                  [gymId]: {
                    ...existingGym,
                    current_occupancy: snapshot.current_occupancy,
                    today_revenue: snapshot.today_revenue,
                  },
                },
              }
            : s.gyms;
        return {
          gyms: nextGyms,
          live: { byGym: { ...s.live.byGym, [gymId]: mergedSnapshot } },
        };
      },
    );
  },

  fetchGymAnalytics: (gymId, dateRange, signal) => {
    if (!gymId) return;
    const cacheKey = `${gymId}:${dateRange}`;
    return fetchPanel(
      set,
      'analytics',
      `/api/gyms/${gymId}/analytics?dateRange=${dateRange}`,
      signal,
      'Failed to load analytics',
      (s, report) => ({ analytics: { ...s.analytics, [cacheKey]: report } }),
    );
  },

  fetchCrossGym: (signal) =>
    fetchPanel(
      set,
      'crossGym',
      '/api/analytics/cross-gym',
      signal,
      'Failed to load cross-gym revenue',
      (_s, ranking) => ({ crossGym: ranking }),
    ),

  startSimulator: async (speed) => {
    set((s) => ({ errors: { ...s.errors, sim: null } }));
    try {
      const res = await api('/api/simulator/start', { method: 'POST', body: { speed } });
      set({ sim: res });
    } catch (err) {
      set((s) => ({ errors: { ...s.errors, sim: err.message || 'Failed to start simulator' } }));
    }
  },

  stopSimulator: async () => {
    set((s) => ({ errors: { ...s.errors, sim: null } }));
    try {
      const res = await api('/api/simulator/stop', { method: 'POST' });
      set((s) => ({ sim: { ...s.sim, status: res.status } }));
    } catch (err) {
      set((s) => ({ errors: { ...s.errors, sim: err.message || 'Failed to stop simulator' } }));
    }
  },

  resetSimulator: async () => {
    set((s) => ({ errors: { ...s.errors, sim: null } }));
    try {
      await api('/api/simulator/reset', { method: 'POST' });
      set((s) => ({ sim: { ...s.sim, status: 'paused' } }));
      await get().fetchInitial();
      const { selectedGymId } = get();
      if (selectedGymId) await get().fetchGymLive(selectedGymId);
    } catch (err) {
      set((s) => ({ errors: { ...s.errors, sim: err.message || 'Failed to reset simulator' } }));
    }
  },

  dismissAnomaly: async (id) => {
    try {
      const updated = await api(`/api/anomalies/${id}/dismiss`, { method: 'PATCH' });
      set((s) => ({
        anomalies: {
          ...s.anomalies,
          byId: { ...s.anomalies.byId, [id]: updated },
        },
      }));
    } catch (err) {
      set((s) => ({
        toasts: [
          ...s.toasts.slice(-3),
          { id: `${Date.now()}-err`, severity: 'critical', message: err.message },
        ],
      }));
    }
  },

  handleWsEvent: (msg) => {
    if (!msg || !msg.type) return;

    set((s) => {
      const gym = s.gyms.byId[msg.gym_id];
      const gymName = msg.gym_name || gym?.name || 'Unknown Gym';

      if (msg.type === 'CHECKIN_EVENT' || msg.type === 'CHECKOUT_EVENT') {
        const eventType = msg.type === 'CHECKIN_EVENT' ? 'CHECKIN' : 'CHECKOUT';
        const feedItem = {
          type: eventType,
          gym_id: msg.gym_id,
          gym_name: gymName,
          member_name: msg.member_name,
          timestamp: msg.timestamp,
        };
        return {
          ...patchGymState(
            s,
            msg.gym_id,
            { current_occupancy: msg.current_occupancy },
            { current_occupancy: msg.current_occupancy, capacity_pct: msg.capacity_pct },
          ),
          wsSeqByGym: { ...s.wsSeqByGym, [msg.gym_id]: (s.wsSeqByGym[msg.gym_id] || 0) + 1 },
          feed: [feedItem, ...s.feed].slice(0, 20),
        };
      }

      if (msg.type === 'PAYMENT_EVENT') {
        const feedItem = {
          type: 'PAYMENT',
          gym_id: msg.gym_id,
          gym_name: gymName,
          member_name: msg.member_name,
          timestamp: msg.timestamp || new Date().toISOString(),
          amount: msg.amount,
          plan_type: msg.plan_type,
        };
        return {
          ...patchGymState(
            s,
            msg.gym_id,
            { today_revenue: msg.today_total },
            { today_revenue: msg.today_total },
          ),
          wsSeqByGym: { ...s.wsSeqByGym, [msg.gym_id]: (s.wsSeqByGym[msg.gym_id] || 0) + 1 },
          feed: [feedItem, ...s.feed].slice(0, 20),
        };
      }

      if (msg.type === 'ANOMALY_DETECTED') {
        const anomaly = {
          id: msg.anomaly_id,
          gym_id: msg.gym_id,
          gym_name: gymName,
          type: msg.anomaly_type,
          severity: msg.severity,
          message: msg.message,
          resolved: false,
          dismissed: false,
          detected_at: msg.detected_at || new Date().toISOString(),
          resolved_at: null,
        };
        const exists = Boolean(s.anomalies.byId[anomaly.id]);
        const order = exists ? s.anomalies.order : [anomaly.id, ...s.anomalies.order];
        return {
          anomalies: {
            byId: { ...s.anomalies.byId, [anomaly.id]: anomaly },
            order,
          },
          toasts: [
            ...s.toasts.slice(-3),
            {
              id: anomaly.id,
              severity: anomaly.severity,
              message: `${gymName}: ${anomaly.message}`,
            },
          ],
        };
      }

      if (msg.type === 'ANOMALY_RESOLVED') {
        const existing = s.anomalies.byId[msg.anomaly_id];
        if (!existing) return s;
        return {
          anomalies: {
            ...s.anomalies,
            byId: {
              ...s.anomalies.byId,
              [msg.anomaly_id]: {
                ...existing,
                resolved: true,
                resolved_at: msg.resolved_at,
              },
            },
          },
        };
      }

      return s;
    });
  },
}));
