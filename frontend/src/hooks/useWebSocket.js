import { useEffect } from 'react';
import { useStore } from '../store/useStore.js';

export function useWebSocket() {
  const setWsStatus = useStore((s) => s.setWsStatus);
  const fetchInitial = useStore((s) => s.fetchInitial);
  const fetchGymLive = useStore((s) => s.fetchGymLive);
  const handleWsEvent = useStore((s) => s.handleWsEvent);

  useEffect(() => {
    let closed = false;
    let attempt = 0;
    let hasConnected = false;
    let socket = null;
    let retryTimer = null;
    let fetchCtrl = null;

    function connect() {
      if (closed) return;
      setWsStatus('connecting');
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      socket = new WebSocket(`${proto}//${window.location.host}/ws`);

      socket.onopen = () => {
        attempt = 0;
        setWsStatus('open');
        const state = useStore.getState();
        if (hasConnected || state.errors.gyms) {
          if (fetchCtrl) fetchCtrl.abort();
          fetchCtrl = new AbortController();
          fetchInitial(fetchCtrl.signal);
          if (state.selectedGymId) {
            fetchGymLive(state.selectedGymId, fetchCtrl.signal);
          }
        }
        hasConnected = true;
      };

      socket.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          handleWsEvent(msg);
        } catch {
          // ignore malformed frames
        }
      };

      socket.onerror = () => {
        socket?.close();
      };

      socket.onclose = () => {
        if (closed) return;
        setWsStatus('closed');
        const delay = Math.min(10000, 1000 * 2 ** attempt);
        attempt += 1;
        retryTimer = setTimeout(connect, delay);
      };
    }

    connect();

    return () => {
      closed = true;
      if (retryTimer) clearTimeout(retryTimer);
      if (fetchCtrl) fetchCtrl.abort();
      if (socket) socket.close();
    };
  }, [setWsStatus, fetchInitial, fetchGymLive, handleWsEvent]);
}
