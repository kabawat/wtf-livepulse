const { pool } = require('../../src/db/pool');
const { VALIDATIONS } = require('../../src/db/specQueries');
const { evaluate } = require('../../src/services/anomalyService');

// Re-seeds inside a rolled-back transaction at fixed IST clocks: every time-of-day band and all 7 weekdays.
const CLOCKS = [
  ['Mon just after midnight', '2026-11-16 00:00:30+05:30'],
  ['Tue before most gyms open', '2026-11-17 05:15:00+05:30'],
  ['Wed morning rush', '2026-11-18 08:30:00+05:30'],
  ['Thu afternoon', '2026-11-19 14:30:00+05:30'],
  ['Fri evening rush', '2026-11-20 19:45:00+05:30'],
  ['Sat late night (original failure time)', '2026-11-21 22:28:00+05:30'],
  ['Sun just before midnight', '2026-11-22 23:59:30+05:30'],
];

const RANGES = {
  'Bandra West': [350000, 550000],
  Powai: [300000, 480000],
  'Lajpat Nagar': [250000, 400000],
  Indiranagar: [220000, 380000],
  'Connaught Place': [200000, 350000],
  Koramangala: [180000, 300000],
  'Banjara Hills': [150000, 250000],
  'Sector 18 Noida': [120000, 200000],
  'Salt Lake': [90000, 150000],
  Velachery: [80000, 130000],
};

const VALIDATION_SQL = `SELECT ${VALIDATIONS.map(
  (v) => `(${v.sql.replaceAll('NOW()', '$1::timestamptz')})::float8 AS "${v.id}"`,
).join(', ')}`;

// The detector's revenue windows (anomalyService.runDetectionCycle) evaluated at clock $1.
const REVENUE_SQL = `
  SELECT g.id AS gym_id, g.name AS gym_name, split_part(g.name, ' — ', 2) AS short, g.capacity,
         sum(p.amount) FILTER (WHERE p.paid_at >= $1::timestamptz::date AND p.paid_at <= $1)::float8 AS today,
         count(p.*) FILTER (WHERE p.paid_at >= $1::timestamptz::date AND p.paid_at <= $1)::int AS today_n,
         sum(p.amount) FILTER (WHERE p.paid_at >= $1::timestamptz::date - 7
                                 AND p.paid_at < $1::timestamptz - interval '7 days')::float8 AS baseline,
         count(p.*) FILTER (WHERE p.paid_at >= $1::timestamptz::date - 7
                              AND p.paid_at < $1::timestamptz - interval '7 days')::int AS baseline_n,
         sum(p.amount) FILTER (WHERE p.paid_at >= $1::timestamptz::date - 7
                                 AND p.paid_at < $1::timestamptz::date - 6)::float8 AS last_week_day,
         sum(p.amount) FILTER (WHERE p.paid_at >= $1::timestamptz - interval '30 days')::float8 AS revenue_30d
  FROM gyms g LEFT JOIN payments p ON p.gym_id = g.id
  GROUP BY g.id`;

const INTEGRITY_SQL = `
  SELECT
    (SELECT count(*) FROM payments WHERE paid_at > $1)::int AS future_payments,
    (SELECT count(*) FROM checkins WHERE checked_in > $1 OR checked_out > $1)::int AS future_checkins,
    (SELECT count(*) FROM members WHERE joined_at > $1)::int AS future_joins,
    (SELECT count(*) FROM payments WHERE amount <> CASE plan_type WHEN 'monthly' THEN 1499
                                   WHEN 'quarterly' THEN 3999 ELSE 11999 END)::int AS bad_amount,
    (SELECT count(*) FROM members m WHERE (SELECT count(*) FROM payments p WHERE p.member_id = m.id)
                                   <> CASE m.member_type WHEN 'renewal' THEN 2 ELSE 1 END)::int AS bad_payment_count,
    (SELECT count(*) FROM members m
      WHERE m.last_checkin_at IS DISTINCT FROM (SELECT max(checked_in) FROM checkins c WHERE c.member_id = m.id))::int
      AS last_mismatch,
    (SELECT count(*) FROM checkins WHERE gym_id = (SELECT id FROM gyms WHERE name ILIKE '%Velachery%')
        AND (checked_out IS NULL OR checked_in > $1::timestamptz - interval '2 hours 10 minutes'))::int
      AS velachery_recent,
    (SELECT bool_and(checked_in BETWEEN $1::timestamptz - interval '90 minutes' AND $1) FROM checkins
      WHERE checked_out IS NULL AND gym_id = (SELECT id FROM gyms WHERE name ILIKE '%Bandra%')) AS bandra_recent`;

function revenueMetric(g, today, baseline) {
  return {
    gym_id: g.gym_id,
    gym_name: g.gym_name,
    status: 'active',
    capacity: g.capacity,
    in_operating_hours: false,
    current_occupancy: 0,
    has_recent_checkin: true,
    latest_checkin_at: null,
    today_revenue: today ?? 0,
    baseline_revenue: baseline ?? 0,
    open_anomalies: {},
  };
}

const firing = (metrics) => evaluate(metrics).create.map((a) => a.gym_id);

afterAll(() => pool.end());

describe.each(CLOCKS)('seed at a controlled clock: %s', (label, clock) => {
  let v;
  let gyms;
  let integrity;

  beforeAll(async () => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT reseed_livepulse(0.42, $1)', [clock]);
      [v] = (await client.query(VALIDATION_SQL, [clock])).rows;
      gyms = (await client.query(REVENUE_SQL, [clock])).rows;
      [integrity] = (await client.query(INTEGRITY_SQL, [clock])).rows;
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  }, 90_000);

  test('V1-V10 hold relative to the seed clock', () => {
    const failed = VALIDATIONS.filter(({ id, min, max }) => !(v[id] >= min && v[id] <= max));
    expect(failed.map(({ id }) => [id, v[id]])).toEqual([]);
  });

  test('no future rows, exact prices, payment counts and last_checkin_at consistency', () => {
    expect(integrity).toEqual({
      future_payments: 0,
      future_checkins: 0,
      future_joins: 0,
      bad_amount: 0,
      bad_payment_count: 0,
      last_mismatch: 0,
      velachery_recent: 0,
      bandra_recent: true,
    });
  });

  test('30-day revenue per gym stays inside DS §5.3', () => {
    const out = gyms.filter(
      (g) => !(g.revenue_30d >= RANGES[g.short][0] && g.revenue_30d <= RANGES[g.short][1]),
    );
    expect(out.map((g) => [g.short, g.revenue_30d])).toEqual([]);
  });

  test('Salt Lake meets Scenario C and the detector rule fires for it alone', () => {
    const salt = gyms.find((g) => g.short === 'Salt Lake');
    expect(salt.baseline).toBeGreaterThanOrEqual(15000);
    expect(salt.baseline_n).toBeGreaterThanOrEqual(8);
    expect(salt.baseline_n).toBeLessThanOrEqual(10);
    expect(salt.today ?? 0).toBeLessThanOrEqual(3000);
    expect(salt.today_n).toBeLessThanOrEqual(2);
    expect(firing(gyms.map((g) => revenueMetric(g, g.today, g.baseline)))).toEqual([salt.gym_id]);
  });

  test('other gyms keep real revenue and cannot fire for the rest of the seed day', () => {
    const others = gyms.filter((g) => g.short !== 'Salt Lake');
    expect(others.some((g) => g.last_week_day > 0)).toBe(true);
    expect(
      others.filter((g) => (g.today ?? 0) < (g.last_week_day ?? 0)).map((g) => g.short),
    ).toEqual([]);
    expect(firing(others.map((g) => revenueMetric(g, g.today, g.last_week_day)))).toEqual([]);
  });
});
