const { pool } = require('../../src/db/pool');
const { validateSeed } = require('../../src/db/seeds/seed');
const { BENCHMARKS } = require('../../src/db/specQueries');
const { evaluate } = require('../../src/services/anomalyService');

// Every time-relative check is anchored to the seed's own clock (gyms.created_at = now() at seed time).
const SEED_AT = '(SELECT min(created_at) FROM gyms)';
let gyms;

beforeAll(async () => {
  const { rows } = await pool.query(
    "SELECT id, split_part(name, ' — ', 2) AS short, name, city, capacity, status, opens_at, closes_at FROM gyms",
  );
  gyms = Object.fromEntries(rows.map((g) => [g.short, g]));
});

afterAll(() => pool.end());

function flatten(node) {
  return [node, ...(node.Plans || []).flatMap(flatten)];
}

async function one(sql, params = []) {
  const { rows } = await pool.query(sql, params);
  return rows[0];
}

const GYMS = {
  'Lajpat Nagar': [
    'New Delhi',
    220,
    '05:30',
    '22:30',
    [650, 325, 195, 130, 572, 52, 26, 130],
    [250000, 400000],
  ],
  'Connaught Place': [
    'New Delhi',
    180,
    '06:00',
    '22:00',
    [550, 220, 220, 110, 468, 55, 27, 110],
    [200000, 350000],
  ],
  'Bandra West': [
    'Mumbai',
    300,
    '05:00',
    '23:00',
    [750, 300, 300, 150, 675, 50, 25, 150],
    [350000, 550000],
  ],
  Powai: [
    'Mumbai',
    250,
    '05:30',
    '22:30',
    [600, 240, 240, 120, 522, 52, 26, 120],
    [300000, 480000],
  ],
  Indiranagar: [
    'Bengaluru',
    200,
    '05:30',
    '22:00',
    [550, 220, 220, 110, 490, 40, 20, 110],
    [220000, 380000],
  ],
  Koramangala: [
    'Bengaluru',
    180,
    '06:00',
    '22:00',
    [500, 200, 200, 100, 430, 47, 23, 100],
    [180000, 300000],
  ],
  'Banjara Hills': [
    'Hyderabad',
    160,
    '06:00',
    '22:00',
    [450, 225, 135, 90, 378, 48, 24, 90],
    [150000, 250000],
  ],
  'Sector 18 Noida': [
    'Noida',
    140,
    '06:00',
    '21:30',
    [400, 240, 100, 60, 328, 48, 24, 80],
    [120000, 200000],
  ],
  'Salt Lake': [
    'Kolkata',
    120,
    '06:00',
    '21:00',
    [300, 180, 90, 30, 240, 40, 20, 60],
    [90000, 150000],
  ],
  Velachery: [
    'Chennai',
    110,
    '06:00',
    '21:00',
    [250, 150, 75, 25, 195, 37, 18, 50],
    [80000, 130000],
  ],
};

describe('DS §8 post-seed validation', () => {
  test('V1-V10 all fall inside the specified ranges', async () => {
    const results = await validateSeed(pool);
    expect(results.filter((r) => !r.pass)).toEqual([]);
  });
});

describe('gyms and members', () => {
  test('exactly the 10 specified gyms, all active', () => {
    expect(Object.keys(gyms).sort()).toEqual(Object.keys(GYMS).sort());
    for (const [short, [city, capacity, opens, closes]] of Object.entries(GYMS)) {
      expect(gyms[short]).toMatchObject({
        name: `WTF Gyms — ${short}`,
        city,
        capacity,
        status: 'active',
        opens_at: `${opens}:00`,
        closes_at: `${closes}:00`,
      });
    }
  });

  test('member, plan, status and renewal counts match DS §3.1 per gym', async () => {
    const { rows } = await pool.query(
      `SELECT split_part(g.name, ' — ', 2) AS short,
              json_build_array(count(*), count(*) FILTER (WHERE m.plan_type = 'monthly'),
                count(*) FILTER (WHERE m.plan_type = 'quarterly'), count(*) FILTER (WHERE m.plan_type = 'annual'),
                count(*) FILTER (WHERE m.status = 'active'), count(*) FILTER (WHERE m.status = 'inactive'),
                count(*) FILTER (WHERE m.status = 'frozen'), count(*) FILTER (WHERE m.member_type = 'renewal')) AS counts
       FROM members m JOIN gyms g ON g.id = m.gym_id GROUP BY g.name`,
    );
    const actual = Object.fromEntries(rows.map((r) => [r.short, r.counts]));
    for (const [short, spec] of Object.entries(GYMS)) expect(actual[short]).toEqual(spec[4]);
  });

  test('names, unique emails and phone formats', async () => {
    const r = await one(
      `SELECT count(*) FILTER (WHERE name !~ '^[A-Z][a-z]+ [A-Z][a-z]+$')::int AS bad_names,
              count(*) FILTER (WHERE email !~ '^[a-z]+\\.[a-z]+[0-9]+@gmail\\.com$')::int AS bad_emails,
              (count(*) - count(DISTINCT email))::int AS dup_emails,
              count(*) FILTER (WHERE phone !~ '^[987][0-9]{9}$')::int AS bad_phones,
              count(DISTINCT name)::int AS names
       FROM members`,
    );
    expect(r).toMatchObject({ bad_names: 0, bad_emails: 0, dup_emails: 0, bad_phones: 0 });
    expect(r.names).toBeGreaterThan(500);
  });

  test('join and expiry dates follow the plan and status rules', async () => {
    const r = await one(
      `SELECT count(*) FILTER (WHERE member_type = 'new' AND status <> 'inactive'
                                 AND joined_at < ${SEED_AT} - interval '90 days')::int AS new_too_old,
              count(*) FILTER (WHERE member_type = 'new' AND status = 'inactive'
                                 AND joined_at NOT BETWEEN ${SEED_AT} - interval '180 days'
                                                       AND ${SEED_AT} - interval '91 days')::int AS inactive_window,
              count(*) FILTER (WHERE joined_at > ${SEED_AT})::int AS future_joins,
              count(*) FILTER (WHERE plan_expires_at <= joined_at)::int AS bad_expiry
       FROM members`,
    );
    expect(r).toEqual({ new_too_old: 0, inactive_window: 0, future_joins: 0, bad_expiry: 0 });
  });

  test('churn tiers: at least 150 HIGH and 80 CRITICAL active members', async () => {
    const r = await one(
      `SELECT count(*) FILTER (WHERE last_checkin_at >= ${SEED_AT} - interval '60 days'
                                 AND last_checkin_at < ${SEED_AT} - interval '45 days')::int AS high,
              count(*) FILTER (WHERE last_checkin_at < ${SEED_AT} - interval '60 days')::int AS critical
       FROM members WHERE status = 'active'`,
    );
    expect(r.high).toBeGreaterThanOrEqual(150);
    expect(r.critical).toBeGreaterThanOrEqual(80);
  });
});

describe('check-ins', () => {
  test('referential and timestamp consistency', async () => {
    const r = await one(
      `SELECT
         (SELECT count(*) FROM members m
           WHERE m.last_checkin_at IS DISTINCT FROM (SELECT max(checked_in) FROM checkins c WHERE c.member_id = m.id))::int AS last_mismatch,
         (SELECT count(*) FROM checkins c JOIN members m ON m.id = c.member_id WHERE c.gym_id <> m.gym_id)::int AS wrong_gym,
         (SELECT count(*) FROM checkins c JOIN members m ON m.id = c.member_id WHERE c.checked_in < m.joined_at)::int AS before_join,
         (SELECT count(*) FROM checkins WHERE checked_in > ${SEED_AT} OR checked_out > ${SEED_AT})::int AS future,
         (SELECT count(*) FROM checkins WHERE checked_out IS NOT NULL
             AND checked_out - checked_in NOT BETWEEN interval '45 minutes' AND interval '90 minutes')::int AS bad_duration,
         (SELECT count(*) FROM checkins WHERE checked_out IS NULL
             AND checked_in < ${SEED_AT} - interval '90 minutes')::int AS stale_open,
         (SELECT count(*) FROM (SELECT checked_in, lag(checked_out) OVER (PARTITION BY member_id ORDER BY checked_in) AS prev_out
                                FROM checkins) x WHERE checked_in < prev_out)::int AS overlaps,
         (SELECT count(*) FROM members WHERE status = 'active' AND last_checkin_at IS NULL
             AND joined_at < ${SEED_AT} - interval '2 days')::int AS never_visited`,
    );
    expect(r).toEqual({
      last_mismatch: 0,
      wrong_gym: 0,
      before_join: 0,
      future: 0,
      bad_duration: 0,
      stale_open: 0,
      overlaps: 0,
      never_visited: 0,
    });
  });

  test('historical sessions sit inside gym hours and the DS 05:30-22:30 traffic window', async () => {
    const r = await one(
      `SELECT count(*) FILTER (WHERE c.checked_in::time < g.opens_at OR c.checked_in::time >= g.closes_at)::int AS outside_hours,
              count(*) FILTER (WHERE c.checked_in::time < '05:30' OR c.checked_in::time >= '22:30')::int AS outside_blocks
       FROM checkins c JOIN gyms g ON g.id = c.gym_id WHERE c.checked_out IS NOT NULL`,
    );
    expect(r).toEqual({ outside_hours: 0, outside_blocks: 0 });
  });

  test('hourly volume follows the DS §4.1 multipliers (±0.05)', async () => {
    const { rows } = await pool.query(
      `WITH b(lo, hi, mult) AS (VALUES (time '05:30', time '07:00', 0.6), (time '07:00', time '10:00', 1.0),
              (time '10:00', time '12:00', 0.4), (time '12:00', time '14:00', 0.3), (time '14:00', time '17:00', 0.2),
              (time '17:00', time '21:00', 0.9), (time '21:00', time '22:30', 0.35)),
       per AS (SELECT b.mult, count(*) / (EXTRACT(EPOCH FROM b.hi - b.lo) / 3600) AS per_hour
               FROM checkins c JOIN gyms g ON g.id = c.gym_id
               JOIN b ON c.checked_in::time >= b.lo AND c.checked_in::time < b.hi
               WHERE c.checked_out IS NOT NULL AND g.opens_at <= '05:30' AND g.closes_at >= '22:30'
               GROUP BY b.mult, b.lo, b.hi)
       SELECT mult::float8 AS expected, (per_hour / max(per_hour) OVER ())::float8 AS observed FROM per`,
    );
    expect(rows).toHaveLength(7);
    for (const { expected, observed } of rows)
      expect(Math.abs(observed - expected)).toBeLessThan(0.05);
  });

  test('weekday volume follows the DS §4.2 multipliers (±0.05)', async () => {
    const { rows } = await pool.query(
      `WITH d AS (SELECT checked_in::date AS dt, count(*) AS n FROM checkins
                  WHERE checked_in >= ${SEED_AT}::date - 56 AND checked_in < ${SEED_AT}::date GROUP BY 1),
            a AS (SELECT extract(isodow FROM dt)::int AS dow, avg(n) AS per_day FROM d GROUP BY 1)
       SELECT (ARRAY[1.00, 0.95, 0.90, 0.95, 0.85, 0.70, 0.45])[dow]::float8 AS expected,
              (per_day / (SELECT per_day FROM a WHERE dow = 1))::float8 AS observed
       FROM a`,
    );
    expect(rows).toHaveLength(7);
    for (const { expected, observed } of rows)
      expect(Math.abs(observed - expected)).toBeLessThan(0.05);
  });
});

describe('payments', () => {
  test('prices, counts per member, timing and expiry are consistent', async () => {
    const r = await one(
      `WITH p AS (SELECT member_id, count(*) AS n, min(paid_at) AS first_at, max(paid_at) AS last_at,
                         string_agg(payment_type, ',' ORDER BY paid_at) AS types
                  FROM payments GROUP BY member_id),
            d AS (SELECT m.*, p.n, p.first_at, p.last_at, p.types,
                         CASE m.plan_type WHEN 'monthly' THEN interval '30 days'
                              WHEN 'quarterly' THEN interval '90 days' ELSE interval '365 days' END AS dur
                  FROM members m JOIN p ON p.member_id = m.id)
       SELECT
         (SELECT count(*) FROM payments WHERE amount <> CASE plan_type WHEN 'monthly' THEN 1499
                                        WHEN 'quarterly' THEN 3999 ELSE 11999 END)::int AS bad_amount,
         (SELECT count(*) FROM payments p JOIN members m ON m.id = p.member_id
           WHERE p.plan_type <> m.plan_type OR p.gym_id <> m.gym_id)::int AS mismatched,
         (SELECT count(*) FROM payments WHERE paid_at > ${SEED_AT})::int AS future,
         (SELECT count(*) FROM members WHERE id NOT IN (SELECT member_id FROM payments))::int AS unpaid,
         (SELECT count(*) FROM d WHERE member_type = 'new' AND (n <> 1 OR types <> 'new'))::int AS bad_new,
         (SELECT count(*) FROM d WHERE member_type = 'renewal'
             AND (n <> 2 OR types <> 'new,renewal' OR last_at - first_at <> dur))::int AS bad_renewal,
         (SELECT count(*) FROM d WHERE abs(EXTRACT(EPOCH FROM first_at - joined_at)) > 300)::int AS join_gap,
         (SELECT count(*) FROM d WHERE plan_expires_at <> last_at + dur)::int AS bad_expiry`,
    );
    expect(r).toEqual({
      bad_amount: 0,
      mismatched: 0,
      future: 0,
      unpaid: 0,
      bad_new: 0,
      bad_renewal: 0,
      join_gap: 0,
      bad_expiry: 0,
    });
  });

  test('30-day revenue per gym falls inside the DS §5.3 range', async () => {
    const { rows } = await pool.query(
      `SELECT split_part(g.name, ' — ', 2) AS short, coalesce(sum(p.amount), 0)::float8 AS revenue
       FROM gyms g LEFT JOIN payments p ON p.gym_id = g.id AND p.paid_at >= ${SEED_AT} - interval '30 days'
       GROUP BY g.name`,
    );
    for (const { short, revenue } of rows) {
      const [min, max] = GYMS[short][5];
      expect({ short, revenue, inRange: revenue >= min && revenue <= max }).toMatchObject({
        inRange: true,
      });
    }
  });
});

describe('anomaly scenarios (DS §6), with no anomalies seeded', () => {
  test('no anomaly rows are inserted by the seed', async () => {
    expect((await one('SELECT count(*)::int AS n FROM anomalies')).n).toBe(0);
  });

  test('A: Velachery has no open sessions and its last check-in is >= 2h10m before the seed', async () => {
    const r = await one(
      `SELECT count(*) FILTER (WHERE checked_out IS NULL)::int AS open,
              ${SEED_AT} - max(checked_in) >= interval '2 hours 10 minutes' AS quiet
       FROM checkins WHERE gym_id = $1`,
      [gyms.Velachery.id],
    );
    expect(r).toEqual({ open: 0, quiet: true });
  });

  test('B: Bandra West has 275-295 open sessions, all started in the 90 minutes before the seed', async () => {
    const r = await one(
      `SELECT count(*)::int AS open,
              bool_and(checked_in BETWEEN ${SEED_AT} - interval '90 minutes' AND ${SEED_AT}) AS recent
       FROM checkins WHERE gym_id = $1 AND checked_out IS NULL`,
      [gyms['Bandra West'].id],
    );
    expect(r.open).toBeGreaterThanOrEqual(275);
    expect(r.open).toBeLessThanOrEqual(295);
    expect(r.recent).toBe(true);
    expect(r.open / gyms['Bandra West'].capacity).toBeGreaterThan(0.9);
  });

  test('C: Salt Lake revenue is >70% below the same weekday last week; no other gym drops', async () => {
    const { rows } = await pool.query(
      `SELECT g.id AS gym_id, g.name AS gym_name, split_part(g.name, ' — ', 2) AS short,
         (SELECT coalesce(sum(amount), 0) FROM payments p WHERE p.gym_id = g.id
            AND p.paid_at >= ${SEED_AT}::date AND p.paid_at <= ${SEED_AT})::float8 AS today,
         (SELECT count(*) FROM payments p WHERE p.gym_id = g.id
            AND p.paid_at >= ${SEED_AT}::date AND p.paid_at <= ${SEED_AT})::int AS today_n,
         (SELECT coalesce(sum(amount), 0) FROM payments p WHERE p.gym_id = g.id
            AND p.paid_at >= ${SEED_AT}::date - 7 AND p.paid_at < ${SEED_AT} - interval '7 days')::float8 AS baseline,
         (SELECT count(*) FROM payments p WHERE p.gym_id = g.id
            AND p.paid_at >= ${SEED_AT}::date - 7 AND p.paid_at < ${SEED_AT} - interval '7 days')::int AS baseline_n,
         (SELECT coalesce(sum(amount), 0) FROM payments p WHERE p.gym_id = g.id
            AND p.paid_at >= ${SEED_AT}::date - 7 AND p.paid_at < ${SEED_AT}::date - 6)::float8 AS last_week_day
       FROM gyms g`,
    );
    const salt = rows.find((g) => g.short === 'Salt Lake');
    expect(salt.baseline).toBeGreaterThanOrEqual(15000);
    expect(salt.baseline_n).toBeGreaterThanOrEqual(8);
    expect(salt.baseline_n).toBeLessThanOrEqual(10);
    expect(salt.today).toBeLessThanOrEqual(3000);
    expect(salt.today_n).toBeLessThanOrEqual(2);

    // The detector's own rule decides; no noise floor and no gym names inside the rule.
    const metric = (g, baseline) => ({
      gym_id: g.gym_id,
      gym_name: g.gym_name,
      status: 'active',
      capacity: 1,
      in_operating_hours: false,
      current_occupancy: 0,
      has_recent_checkin: true,
      today_revenue: g.today,
      baseline_revenue: baseline,
      open_anomalies: {},
    });
    const fires = (pick) =>
      evaluate(rows.map((g) => metric(g, pick(g)))).create.map((a) => a.gym_id);
    expect(fires((g) => g.baseline)).toEqual([salt.gym_id]);
    // Later in the seed day the baseline grows to the whole of last week's day; others still hold.
    expect(fires((g) => g.last_week_day)).toEqual([salt.gym_id]);
  });
});

describe('post-seed maintenance and query plans', () => {
  test('the heatmap view is populated for every gym and statistics are fresh', async () => {
    const r = await one(
      `SELECT (SELECT count(DISTINCT gym_id) FROM gym_hourly_stats)::int AS gyms,
              (SELECT sum(checkin_count) FROM gym_hourly_stats)::int AS total,
              (SELECT count(*) FROM checkins WHERE checked_in >= now() - interval '7 days')::int AS week,
              (SELECT last_analyze IS NOT NULL OR last_autoanalyze IS NOT NULL
                 FROM pg_stat_user_tables WHERE relname = 'checkins') AS analyzed`,
    );
    expect(r.gyms).toBe(10);
    expect(r.analyzed).toBe(true);
    expect(Math.abs(r.total - r.week)).toBeLessThan(r.week * 0.01);
  });

  test.each(BENCHMARKS.map((b) => [b.id, b]))(
    '%s runs on seeded data without a Seq Scan on checkins/payments',
    async (id, bench) => {
      const params = bench.sql.includes('$1') ? [gyms['Bandra West'].id] : [];
      const { rows } = await pool.query(`EXPLAIN (ANALYZE, FORMAT JSON) ${bench.sql}`, params);
      const nodes = flatten(rows[0]['QUERY PLAN'][0].Plan);
      const seqScans = nodes
        .filter((n) => n['Node Type'] === 'Seq Scan')
        .map((n) => n['Relation Name']);
      expect(seqScans.filter((r) => r === 'checkins' || r === 'payments')).toEqual([]);
      const indexes = nodes.map((n) => n['Index Name']).filter(Boolean);
      if (id !== 'Q6') expect(indexes).toContain(bench.index);
    },
  );
});
