const http = require('http');
const request = require('supertest');
const WebSocket = require('ws');
const { createPool } = require('../../src/db/pool');
const { createApp } = require('../../src/app');
const { createWsServer } = require('../../src/websocket/server');
const { createAnomalyListener } = require('../../src/db/listener');
const { createSimulatorService } = require('../../src/services/simulatorService');
const { runDetectionCycle, getAnomalies } = require('../../src/services/anomalyService');
const statsService = require('../../src/services/statsService');

describe('REST API, WebSocket, Anomaly Engine & Plan Guard', () => {
  let pool;
  let server;
  let wsServer;
  let listener;
  let simulator;
  let app;
  let baseUrl;
  let bandraId;
  let saltLakeId;
  let maxCheckinId;
  let openCheckinIds;
  let testStartTime;

  beforeAll(async () => {
    pool = createPool(process.env.DATABASE_URL);
    server = http.createServer();
    wsServer = createWsServer(server);
    simulator = createSimulatorService({ db: pool, broadcast: wsServer.broadcast });
    app = createApp({ db: pool, simulator, broadcast: wsServer.broadcast });
    server.on('request', app);

    listener = createAnomalyListener({
      connectionString: process.env.DATABASE_URL,
      db: pool,
      broadcast: wsServer.broadcast,
    });
    await listener.connect();

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;

    const { rows } = await pool.query('SELECT id, name FROM gyms');
    bandraId = rows.find((g) => g.name.includes('Bandra West')).id;
    saltLakeId = rows.find((g) => g.name.includes('Salt Lake')).id;

    const { rows: snap } = await pool.query(
      'SELECT COALESCE(MAX(id), 0)::bigint AS max_id, NOW() AS ts FROM checkins',
    );
    maxCheckinId = snap[0].max_id;
    testStartTime = snap[0].ts;
    const { rows: openRows } = await pool.query(
      'SELECT id FROM checkins WHERE checked_out IS NULL',
    );
    openCheckinIds = openRows.map((r) => r.id);
  });

  afterAll(async () => {
    await listener.close();
    await wsServer.close();
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));

    await pool.query('DELETE FROM anomalies');
    await pool.query('ANALYZE anomalies');
    const { rows: addedCheckins } = await pool.query(
      'DELETE FROM checkins WHERE id > $1 RETURNING member_id',
      [maxCheckinId],
    );
    if (addedCheckins.length > 0) {
      const mIds = [...new Set(addedCheckins.map((r) => r.member_id))];
      await pool.query(
        `UPDATE members m
         SET last_checkin_at = (SELECT MAX(checked_in) FROM checkins c WHERE c.member_id = m.id)
         WHERE m.id = ANY($1::uuid[])`,
        [mIds],
      );
    }
    const { rows: addedPayments } = await pool.query(
      'DELETE FROM payments WHERE paid_at >= $1 RETURNING member_id',
      [testStartTime],
    );
    if (addedPayments.length > 0) {
      const mIds = [...new Set(addedPayments.map((r) => r.member_id))];
      await pool.query(
        `UPDATE members m
         SET plan_expires_at = (
           SELECT MAX(p.paid_at) FROM payments p WHERE p.member_id = m.id
         ) + CASE m.plan_type
               WHEN 'annual' THEN INTERVAL '365 days'
               WHEN 'quarterly' THEN INTERVAL '90 days'
               ELSE INTERVAL '30 days'
             END
         WHERE m.id = ANY($1::uuid[])`,
        [mIds],
      );
    }
    if (openCheckinIds.length > 0) {
      await pool.query('UPDATE checkins SET checked_out = NULL WHERE id = ANY($1::bigint[])', [
        openCheckinIds,
      ]);
    }
    await pool.end();
  });

  test('GET /api/gyms returns 10 gyms with exact required fields', async () => {
    const res = await request(app).get('/api/gyms').expect(200);
    expect(res.body).toHaveLength(10);
    for (const g of res.body) {
      expect(g).toEqual(
        expect.objectContaining({
          id: expect.any(String),
          name: expect.any(String),
          city: expect.any(String),
          capacity: expect.any(Number),
          current_occupancy: expect.any(Number),
          today_revenue: expect.any(Number),
          status: 'active',
        }),
      );
    }
  });

  test('GET /api/gyms/:id/live returns snapshot and validates UUID / 404', async () => {
    const res = await request(app).get(`/api/gyms/${bandraId}/live`).expect(200);
    expect(res.body).toEqual(
      expect.objectContaining({
        id: bandraId,
        current_occupancy: expect.any(Number),
        capacity_pct: expect.any(Number),
        today_revenue: expect.any(Number),
        recent_events: expect.any(Array),
        active_anomalies: expect.any(Array),
      }),
    );

    await request(app).get('/api/gyms/not-a-uuid/live').expect(400);
    await request(app).get('/api/gyms/00000000-0000-4000-8000-000000000000/live').expect(404);
  });

  test('GET /api/gyms/:id/analytics returns all 4 datasets and validates dateRange', async () => {
    const res = await request(app).get(`/api/gyms/${bandraId}/analytics?dateRange=7d`).expect(200);
    expect(res.body.date_range).toBe('7d');
    expect(res.body.revenue_by_plan).toHaveLength(3);
    expect(res.body.churn_risk.length).toBeGreaterThan(0);
    expect(res.body.new_vs_renewal).toEqual(
      expect.objectContaining({
        new: expect.any(Number),
        renewal: expect.any(Number),
        new_pct: expect.any(Number),
        renewal_pct: expect.any(Number),
      }),
    );

    await request(app).get(`/api/gyms/${bandraId}/analytics?dateRange=14d`).expect(400);
    await request(app).get('/api/gyms/00000000-0000-4000-8000-000000000000/analytics').expect(404);
  });

  test('GET /api/analytics/cross-gym returns 10 gyms ranked descending', async () => {
    const res = await request(app).get('/api/analytics/cross-gym').expect(200);
    expect(res.body).toHaveLength(10);
    expect(res.body[0].rank).toBe(1);
    for (let i = 1; i < res.body.length; i += 1) {
      expect(res.body[i].total_revenue).toBeLessThanOrEqual(res.body[i - 1].total_revenue);
    }
  });

  test('GET /api/events returns recent events and validates limit', async () => {
    const res = await request(app).get('/api/events?limit=10').expect(200);
    expect(res.body.length).toBeLessThanOrEqual(10);
    await request(app).get('/api/events?limit=999').expect(400);
  });

  test('GET /api/anomalies returns empty array when none exist, then detector creates anomalies', async () => {
    await pool.query('DELETE FROM anomalies');
    await pool.query('ANALYZE anomalies');
    const empty = await request(app).get('/api/anomalies').expect(200);
    expect(empty.body).toEqual([]);

    const result = await runDetectionCycle(pool);
    expect(result.created).toBeGreaterThanOrEqual(2);

    const active = await request(app).get('/api/anomalies').expect(200);
    expect(active.body.some((a) => a.gym_id === bandraId && a.type === 'capacity_breach')).toBe(
      true,
    );
    expect(active.body.some((a) => a.gym_id === saltLakeId && a.type === 'revenue_drop')).toBe(
      true,
    );

    const filtered = await request(app)
      .get(`/api/anomalies?gym_id=${bandraId}&severity=critical`)
      .expect(200);
    expect(filtered.body).toHaveLength(1);
  });

  test('PATCH /api/anomalies/:id/dismiss returns 403 on critical, 200 on warning, 404 on unknown', async () => {
    const { body: list } = await request(app).get('/api/anomalies').expect(200);
    const critical = list.find((a) => a.severity === 'critical');
    const warning = list.find((a) => a.severity === 'warning');
    expect(critical).toBeDefined();
    expect(warning).toBeDefined();

    await request(app).patch(`/api/anomalies/${critical.id}/dismiss`).expect(403);

    const dismissed = await request(app).patch(`/api/anomalies/${warning.id}/dismiss`).expect(200);
    expect(dismissed.body.dismissed).toBe(true);

    await request(app)
      .patch('/api/anomalies/00000000-0000-4000-8000-000000000000/dismiss')
      .expect(404);
    await request(app).patch('/api/anomalies/bad-uuid/dismiss').expect(400);
  });

  test('WebSocket broadcasts NOTIFY anomaly events and simulator events', async () => {
    const messages = [];
    const ws = new WebSocket(baseUrl.replace('http', 'ws') + '/ws');
    await new Promise((resolve) => ws.on('open', resolve));
    ws.on('message', (buf) => messages.push(JSON.parse(buf.toString())));

    // Start simulator and run one tick
    const startRes = await request(app).post('/api/simulator/start').send({ speed: 5 }).expect(200);
    expect(startRes.body).toEqual({ status: 'running', speed: 5 });

    const tickRes = await simulator.tick();
    expect(tickRes.events).toBeGreaterThan(0);

    // Insert a test anomaly directly in DB to verify LISTEN/NOTIFY -> WS
    const { rows } = await pool.query(
      `INSERT INTO anomalies (gym_id, type, severity, message)
       VALUES ($1, 'zero_checkins', 'warning', 'Test notify')
       ON CONFLICT (gym_id, type) WHERE resolved = FALSE DO NOTHING
       RETURNING id`,
      [bandraId],
    );

    await new Promise((r) => setTimeout(r, 250));
    expect(messages.some((m) => m.type === 'CHECKIN_EVENT' || m.type === 'CHECKOUT_EVENT')).toBe(
      true,
    );
    if (rows.length > 0) {
      expect(
        messages.some((m) => m.type === 'ANOMALY_DETECTED' && m.anomaly_id === rows[0].id),
      ).toBe(true);
      await pool.query('DELETE FROM anomalies WHERE id = $1', [rows[0].id]);
    }

    ws.close();
    await request(app).post('/api/simulator/stop').expect(200);
    await request(app).post('/api/simulator/start').send({ speed: 2 }).expect(400);
  });

  test('POST /api/simulator/reset clears open checkins and detector auto-resolves Bandra breach', async () => {
    const { rows: beforeOpen } = await pool.query(
      'SELECT id FROM checkins WHERE checked_out IS NULL',
    );
    const openIds = beforeOpen.map((r) => r.id);
    const { rows: openGyms } = await pool.query(
      'SELECT DISTINCT gym_id FROM checkins WHERE checked_out IS NULL',
    );

    const messages = [];
    const ws = new WebSocket(baseUrl.replace('http', 'ws') + '/ws');
    await new Promise((resolve) => ws.on('open', resolve));
    ws.on('message', (buf) => messages.push(JSON.parse(buf.toString())));

    const resetRes = await request(app).post('/api/simulator/reset').expect(200);
    expect(resetRes.body).toEqual({ status: 'reset' });

    // Other clients learn every previously occupied gym is now empty.
    await new Promise((r) => setTimeout(r, 100));
    ws.close();
    expect(messages.map((m) => m.gym_id).sort()).toEqual(openGyms.map((g) => g.gym_id).sort());
    for (const m of messages) {
      expect(m).toEqual({
        type: 'CHECKOUT_EVENT',
        gym_id: m.gym_id,
        member_name: expect.any(String),
        timestamp: expect.any(String),
        current_occupancy: 0,
        capacity_pct: 0,
      });
    }

    const { rows: openRows } = await pool.query(
      'SELECT COUNT(*)::int AS cnt FROM checkins WHERE checked_out IS NULL',
    );
    expect(openRows[0].cnt).toBe(0);

    const cycle = await runDetectionCycle(pool);
    expect(cycle.resolved).toBeGreaterThanOrEqual(1);

    const resolvedList = await request(app).get('/api/anomalies?include_resolved=true').expect(200);
    expect(resolvedList.body.some((a) => a.type === 'capacity_breach' && a.resolved === true)).toBe(
      true,
    );

    if (openIds.length > 0) {
      await pool.query('UPDATE checkins SET checked_out = NULL WHERE id = ANY($1::bigint[])', [
        openIds,
      ]);
    }
  });

  test('GET /api/anomalies?include_resolved=true keeps resolved anomalies for 24h, then archives them', async () => {
    const { rows } = await pool.query(
      `INSERT INTO anomalies (gym_id, type, severity, message, resolved, resolved_at, detected_at)
       VALUES ($1, 'zero_checkins', 'warning', 'resolved 23h ago', TRUE, NOW() - INTERVAL '23 hours', NOW() - INTERVAL '26 hours'),
              ($1, 'zero_checkins', 'warning', 'resolved 25h ago', TRUE, NOW() - INTERVAL '25 hours', NOW() - INTERVAL '27 hours')
       RETURNING id, message`,
      [saltLakeId],
    );
    const ids = Object.fromEntries(rows.map((r) => [r.message, r.id]));
    try {
      const withResolved = await request(app)
        .get('/api/anomalies?include_resolved=true')
        .expect(200);
      const seen = withResolved.body.map((a) => a.id);
      expect(seen).toContain(ids['resolved 23h ago']);
      expect(seen).not.toContain(ids['resolved 25h ago']);

      const active = await request(app).get('/api/anomalies').expect(200);
      expect(active.body.map((a) => a.id)).not.toContain(ids['resolved 23h ago']);
    } finally {
      await pool.query('DELETE FROM anomalies WHERE id = ANY($1::uuid[])', [Object.values(ids)]);
    }
  });

  describe('Plan guard: no Seq Scan on checkins or payments in any SQL the services issue', () => {
    let statements;

    function forbiddenScans(node) {
      const own =
        node['Node Type'] === 'Seq Scan' && ['checkins', 'payments'].includes(node['Relation Name'])
          ? [node['Relation Name']]
          : [];
      return [...own, ...(node.Plans || []).flatMap(forbiddenScans)];
    }

    async function scans() {
      const found = [];
      for (const [text, params] of statements) {
        const { rows } = await pool.query(`EXPLAIN (FORMAT JSON) ${text}`, params);
        const bad = forbiddenScans(rows[0]['QUERY PLAN'][0].Plan);
        if (bad.length) found.push({ sql: text.replace(/\s+/g, ' ').slice(0, 90), bad });
      }
      return found;
    }

    beforeAll(async () => {
      statements = new Map();
      const record = (q, values) => {
        const text = typeof q === 'string' ? q : q.text;
        if (/^\s*(SELECT|WITH|INSERT|UPDATE|DELETE)/i.test(text)) {
          statements.set(text, (typeof q === 'string' ? values : q.values) || []);
        }
      };
      const wrap = (target) => ({
        query: (q, values) => {
          record(q, values);
          return target.query(q, values);
        },
      });
      const db = {
        ...wrap(pool),
        connect: async () => {
          const client = await pool.connect();
          return { ...wrap(client), release: () => client.release() };
        },
      };

      await statsService.getGyms(db);
      await statsService.getGymLive(db, bandraId);
      for (const range of ['7d', '30d', '90d'])
        await statsService.getGymAnalytics(db, bandraId, range);
      await statsService.getCrossGymRevenue(db);
      await statsService.getRecentEvents(db, 20);
      await getAnomalies(db, { gym_id: bandraId, severity: 'warning', include_resolved: true });
      await runDetectionCycle(db);
      const sim = createSimulatorService({ db, broadcast: () => {} });
      sim.start(10);
      await sim.tick();
      sim.stop();
      expect(statements.size).toBeGreaterThanOrEqual(10);
    });

    test('on the seeded dataset', async () => {
      expect(await scans()).toEqual([]);
    });

    test('after three hours of 10x simulator volume (5,400 payments, 100,000 check-ins)', async () => {
      await pool.query(
        `INSERT INTO payments (member_id, gym_id, amount, plan_type, payment_type, paid_at, notes)
         SELECT m.id, m.gym_id, 1499, 'monthly', 'renewal', NOW() - g * INTERVAL '2 seconds', 'plan-guard'
         FROM generate_series(1, 5400) g
         JOIN (SELECT id, gym_id, row_number() OVER (ORDER BY id) AS rn FROM members) m ON m.rn = 1 + g % 5000`,
      );
      const { rows } = await pool.query(
        `INSERT INTO checkins (member_id, gym_id, checked_in, checked_out)
         SELECT m.id, m.gym_id, NOW() - g * INTERVAL '100 ms', NOW() - g * INTERVAL '100 ms' + INTERVAL '1 second'
         FROM generate_series(1, 100000) g
         JOIN (SELECT id, gym_id, row_number() OVER (ORDER BY id) AS rn FROM members) m ON m.rn = 1 + g % 5000
         RETURNING id`,
      );
      try {
        await pool.query('VACUUM ANALYZE payments, checkins');
        expect(await scans()).toEqual([]);
      } finally {
        await pool.query("DELETE FROM payments WHERE notes = 'plan-guard'");
        await pool.query('DELETE FROM checkins WHERE id >= $1', [rows[0].id]);
        await pool.query('VACUUM ANALYZE payments, checkins');
      }
    }, 60_000);
  });
});
