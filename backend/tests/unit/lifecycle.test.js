const EventEmitter = require('events');
const http = require('http');
const { WebSocket } = require('ws');
const { createWsServer } = require('../../src/websocket/server');
const { seedCheck } = require('../../src/db/seeds/seed');
const statsService = require('../../src/services/statsService');

describe('websocket server heartbeat and broadcast', () => {
  test('broadcasts JSON to open clients and terminates unresponsive clients on heartbeat', async () => {
    const server = http.createServer();
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const { port } = server.address();
    const wsServer = createWsServer(server, { heartbeatMs: 40 });

    const client = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    await new Promise((r) => client.on('open', r));

    const received = [];
    client.on('message', (d) => received.push(JSON.parse(d.toString())));
    wsServer.broadcast({ type: 'PING_TEST', ok: true });
    await new Promise((r) => setTimeout(r, 25));
    expect(received).toEqual([{ type: 'PING_TEST', ok: true }]);

    // Wait for at least one heartbeat cycle (client responds with pong automatically)
    await new Promise((r) => setTimeout(r, 65));
    expect(client.readyState).toBe(WebSocket.OPEN);

    client.close();
    await wsServer.close();
    await new Promise((r) => server.close(r));
  });

  test('terminates stale client that stops answering pings', async () => {
    const server = http.createServer();
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const { port } = server.address();
    const wsServer = createWsServer(server, { heartbeatMs: 30 });

    const client = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    await new Promise((r) => client.on('open', r));
    // Suppress automatic pong responses to simulate a dead TCP peer
    client.pong = () => {};
    // Force socket.isAlive = false by waiting two intervals
    const closed = new Promise((r) => client.on('close', r));
    await closed;

    await wsServer.close();
    await new Promise((r) => server.close(r));
  });
});

describe('anomaly listener lifecycle and error handling', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.resetModules();
  });

  test('connects, handles error/end reconnects, ignores bad payloads, and closes cleanly', async () => {
    jest.useFakeTimers();
    const fakeClients = [];
    jest.doMock('pg', () => ({
      Client: jest.fn(() => {
        const c = new EventEmitter();
        c.connect = jest.fn().mockResolvedValue();
        c.query = jest.fn().mockResolvedValue();
        c.end = jest.fn().mockResolvedValue();
        fakeClients.push(c);
        return c;
      }),
    }));

    const { createAnomalyListener } = require('../../src/db/listener');
    const db = { query: jest.fn().mockRejectedValue(new Error('db down')) };
    const broadcast = jest.fn();
    const listener = createAnomalyListener({
      connectionString: 'postgres://localhost:5432/db',
      db,
      broadcast,
      reconnectMs: 50,
    });

    await listener.connect();
    expect(fakeClients[0].query).toHaveBeenCalledWith('LISTEN anomaly');

    // Malformed payload and DB error are swallowed safely
    await listener.handleNotification({ channel: 'other', payload: '{}' });
    await listener.handleNotification({ channel: 'anomaly', payload: '{bad json' });
    await listener.handleNotification({
      channel: 'anomaly',
      payload: JSON.stringify({ id: '1', event: 'detected' }),
    });
    expect(broadcast).not.toHaveBeenCalled();

    // Resolved event broadcast
    db.query.mockResolvedValueOnce({
      rows: [
        {
          id: '2',
          gym_id: 'g1',
          gym_name: 'G1',
          type: 'capacity_breach',
          severity: 'critical',
          message: 'ok',
          detected_at: '2026-01-01',
          resolved_at: '2026-01-01',
        },
      ],
    });
    await listener.handleNotification({
      channel: 'anomaly',
      payload: JSON.stringify({ id: '2', event: 'resolved' }),
    });
    expect(broadcast).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'ANOMALY_RESOLVED', anomaly_id: '2', gym_id: 'g1' }),
    );

    // Error + end trigger single scheduled reconnect
    fakeClients[0].emit('error', new Error('conn reset'));
    fakeClients[0].emit('end');
    await jest.advanceTimersByTimeAsync(60);
    expect(fakeClients.length).toBe(2);

    await listener.close();
    expect(fakeClients[1].end).toHaveBeenCalled();
    jest.useRealTimers();
  });
});

describe('pool.waitForDb and seedCheck edge cases', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.resetModules();
  });

  test('waitForDb retries transient errors and throws after max retries', async () => {
    jest.unmock('pg');
    jest.resetModules();
    process.env.DATABASE_URL = 'postgres://localhost:5432/db';
    const { pool, waitForDb } = require('../../src/db/pool');
    const spy = jest
      .spyOn(pool, 'query')
      .mockRejectedValueOnce(new Error('booting'))
      .mockResolvedValueOnce({ rows: [] });

    await waitForDb({ retries: 3, delayMs: 1 });
    expect(spy).toHaveBeenCalledTimes(2);

    spy.mockRejectedValue(new Error('down'));
    await expect(waitForDb({ retries: 2, delayMs: 1 })).rejects.toThrow('down');
    await pool.end();
  });

  test('seedCheck handles missing function and triggers seed when empty', async () => {
    const missingDb = { query: jest.fn().mockResolvedValueOnce({ rows: [{ installed: false }] }) };
    expect(await seedCheck(missingDb)).toEqual({ seeded: false, results: [] });

    const emptyDb = {
      query: jest
        .fn()
        .mockResolvedValueOnce({ rows: [{ installed: true }] })
        .mockResolvedValueOnce({ rows: [{ has_data: false }] })
        .mockResolvedValueOnce({ rows: [{ seeded: true }] })
        .mockResolvedValueOnce({ rows: [{}] }),
    };
    const res = await seedCheck(emptyDb);
    expect(res.seeded).toBe(true);
    expect(res.results.length).toBeGreaterThan(0);
  });

  test('statsService.refreshHourlyStats invokes DB function', async () => {
    const db = { query: jest.fn().mockResolvedValue({ rows: [] }) };
    await statsService.refreshHourlyStats(db);
    expect(db.query).toHaveBeenCalledWith('SELECT refresh_gym_hourly_stats()');
  });

  test('statsService.getGymAnalytics handles 404, zero ratio total, and unknown dateRange fallback', async () => {
    const db404 = { query: jest.fn().mockResolvedValue({ rows: [] }) };
    await expect(statsService.getGymAnalytics(db404, 'id1', '30d')).rejects.toThrow('not found');

    const dbEmpty = {
      query: jest.fn().mockResolvedValue({
        rows: [
          {
            gym_id: 'id1',
            heatmap: [],
            revenue_by_plan: [],
            churn_risk: [],
            new_cnt: 0,
            renewal_cnt: 0,
          },
        ],
      }),
    };
    const res = await statsService.getGymAnalytics(dbEmpty, 'id1', 'invalid');
    expect(res.new_vs_renewal).toEqual({ new: 0, renewal: 0, new_pct: 0, renewal_pct: 0 });
  });

  test('statsService.getRecentEvents maps payment and checkin rows', async () => {
    const db = {
      query: jest.fn().mockResolvedValue({
        rows: [
          {
            type: 'PAYMENT',
            gym_id: 'g1',
            gym_name: 'G1',
            member_name: 'M1',
            timestamp: '2026-01-01',
            amount: 1499,
            plan_type: 'monthly',
          },
          {
            type: 'CHECKIN',
            gym_id: 'g1',
            gym_name: 'G1',
            member_name: 'M2',
            timestamp: '2026-01-01',
            amount: null,
            plan_type: null,
          },
        ],
      }),
    };
    const rows = await statsService.getRecentEvents(db);
    expect(rows[0].amount).toBe(1499);
    expect(rows[1].amount).toBeUndefined();
  });
});

describe('app.start and graceful shutdown', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.resetModules();
  });

  test('starts all subsystems and shuts down cleanly on SIGTERM', async () => {
    process.env.DATABASE_URL = 'postgres://localhost:5432/db';
    process.env.PORT = '39999';
    const exitSpy = jest.spyOn(process, 'exit').mockImplementation(() => {});
    const stopMock = { stop: jest.fn() };
    const wsClose = jest.fn().mockResolvedValue();
    const listenerClose = jest.fn().mockResolvedValue();
    const poolEnd = jest.fn().mockResolvedValue();

    let start;
    jest.isolateModules(() => {
      jest.doMock('../../src/db/pool', () => ({
        pool: { end: poolEnd, query: jest.fn() },
        waitForDb: jest.fn().mockResolvedValue(),
      }));
      jest.doMock('../../src/db/migrate', () => ({ migrate: jest.fn().mockResolvedValue([]) }));
      jest.doMock('../../src/db/seeds/seed', () => ({
        seedCheck: jest.fn().mockResolvedValue({ seeded: false, results: [] }),
      }));
      jest.doMock('../../src/websocket/server', () => ({
        createWsServer: jest.fn(() => ({ broadcast: jest.fn(), close: wsClose })),
      }));
      jest.doMock('../../src/db/listener', () => ({
        createAnomalyListener: jest.fn(() => ({
          connect: jest.fn().mockResolvedValue(),
          close: listenerClose,
        })),
      }));
      jest.doMock('../../src/jobs/anomalyDetector', () => ({
        startAnomalyDetector: jest.fn(() => stopMock),
      }));
      jest.doMock('../../src/jobs/simulator', () => ({
        startSimulatorJob: jest.fn(() => stopMock),
      }));
      jest.doMock('../../src/jobs/statsRefresher', () => ({
        startStatsRefresher: jest.fn(() => stopMock),
      }));
      ({ start } = require('../../src/app'));
    });

    const clearSpy = jest.spyOn(global, 'clearTimeout');
    await start();
    process.emit('SIGTERM', 'SIGTERM');
    await new Promise((r) => setTimeout(r, 30));
    process.removeAllListeners('SIGTERM');
    process.removeAllListeners('SIGINT');

    expect(stopMock.stop).toHaveBeenCalledTimes(3);
    expect(listenerClose).toHaveBeenCalled();
    expect(wsClose).toHaveBeenCalled();
    expect(poolEnd).toHaveBeenCalled();
    expect(exitSpy).toHaveBeenCalledWith(0);
    // The 10 s force-exit guard must not outlive a clean shutdown.
    expect(clearSpy).toHaveBeenCalled();
    expect(exitSpy).not.toHaveBeenCalledWith(1);
  });
});
