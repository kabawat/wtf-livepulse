const { pool } = require('../../src/db/pool');
const { validateSeed } = require('../../src/db/seeds/seed');

const FINGERPRINT = `SELECT md5(string_agg(name || email || phone || plan_type || member_type || status, ','
                      ORDER BY email)) AS fp FROM members`;

afterAll(() => pool.end());

describe('baseline reset', () => {
  test('reseed_livepulse() rebuilds an identical member baseline for the same seed', async () => {
    const before = (await pool.query(FINGERPRINT)).rows[0].fp;
    await pool.query(
      "INSERT INTO anomalies (gym_id, type, severity, message) SELECT id, 'zero_checkins', 'warning', 'x' FROM gyms LIMIT 1",
    );

    const { rows } = await pool.query('SELECT reseed_livepulse(0.42) AS seeded');
    await pool.query('VACUUM ANALYZE');

    expect(rows[0].seeded).toBe(true);
    expect((await pool.query(FINGERPRINT)).rows[0].fp).toBe(before);
    expect((await pool.query('SELECT count(*)::int AS n FROM anomalies')).rows[0].n).toBe(0);
    expect((await validateSeed(pool)).filter((r) => !r.pass)).toEqual([]);
  }, 120_000);

  test('seed_livepulse() refuses to seed twice', async () => {
    const { rows } = await pool.query(
      'SELECT seed_livepulse() AS seeded, (SELECT count(*)::int FROM members) AS members',
    );
    expect(rows[0]).toEqual({ seeded: false, members: 5000 });
  });
});
