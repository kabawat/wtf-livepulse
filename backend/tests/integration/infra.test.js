const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const request = require('supertest');
const WebSocket = require('ws');
const { pool } = require('../../src/db/pool');
const { migrate } = require('../../src/db/migrate');
const { seedCheck } = require('../../src/db/seeds/seed');
const { createApp } = require('../../src/app');
const { createWsServer } = require('../../src/websocket/server');

afterAll(() => pool.end());

describe('database foundation', () => {
  test('health endpoint reaches the real database', async () => {
    const res = await request(createApp({ db: pool })).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  test('sessions use the Asia/Kolkata time zone', async () => {
    const { rows } = await pool.query("SELECT current_setting('TimeZone') AS tz");
    expect(rows[0].tz).toBe('Asia/Kolkata');
  });

  test('migrate applies pending files once, in order, and records them', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'migrations-'));
    fs.writeFileSync(path.join(dir, '001_probe.sql'), 'CREATE TABLE probe (id INT);');
    fs.writeFileSync(path.join(dir, '002_probe.sql'), 'INSERT INTO probe VALUES (1), (2);');
    fs.writeFileSync(
      path.join(dir, '003_vacuum.sql'),
      '-- migrate:no-transaction\nVACUUM ANALYZE probe;',
    );
    try {
      expect(await migrate(pool, dir)).toEqual([
        '001_probe.sql',
        '002_probe.sql',
        '003_vacuum.sql',
      ]);
      expect(await migrate(pool, dir)).toEqual([]);
      const { rows } = await pool.query('SELECT count(*)::int AS n FROM probe');
      expect(rows[0].n).toBe(2);
    } finally {
      await pool.query('DROP TABLE IF EXISTS probe');
      await pool.query('DELETE FROM schema_migrations WHERE name = ANY($1)', [fs.readdirSync(dir)]);
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('a failing migration rolls back and is not recorded', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'migrations-'));
    fs.writeFileSync(
      path.join(dir, '001_bad.sql'),
      'CREATE TABLE bad_probe (id INT); SELECT * FROM missing_table;',
    );
    try {
      await expect(migrate(pool, dir)).rejects.toThrow(/001_bad\.sql/);
      const { rows } = await pool.query(
        "SELECT to_regclass('bad_probe') AS tbl, (SELECT count(*)::int FROM schema_migrations WHERE name = '001_bad.sql') AS n",
      );
      expect(rows[0]).toEqual({ tbl: null, n: 0 });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('seed check is a no-op on a seeded database and reports V1-V10', async () => {
    const { seeded, results } = await seedCheck(pool);
    expect(seeded).toBe(false);
    expect(results.map((r) => r.id)).toEqual([
      'V1',
      'V2',
      'V3',
      'V4',
      'V5',
      'V6',
      'V7',
      'V8',
      'V9',
      'V10',
    ]);
  });
});

describe('websocket server', () => {
  test('broadcasts JSON to connected clients', async () => {
    const server = http.createServer(createApp({ db: pool }));
    const ws = createWsServer(server);
    await new Promise((resolve) => server.listen(0, resolve));
    const client = new WebSocket(`ws://127.0.0.1:${server.address().port}/ws`);
    await new Promise((resolve) => client.once('open', resolve));
    const message = new Promise((resolve) =>
      client.once('message', (data) => resolve(JSON.parse(data))),
    );
    ws.broadcast({ type: 'PING_TEST', ok: true });
    expect(await message).toEqual({ type: 'PING_TEST', ok: true });
    client.close();
    await ws.close();
    await new Promise((resolve) => server.close(resolve));
  });
});
