const BENCHMARKS = [
  {
    id: 'Q1',
    name: 'Live occupancy — single gym',
    sql: 'SELECT COUNT(*) FROM checkins WHERE gym_id = $1 AND checked_out IS NULL',
    index: 'idx_checkins_live_occupancy',
    targetMs: 0.5,
  },
  {
    id: 'Q2',
    name: "Today's revenue — single gym",
    sql: 'SELECT SUM(amount) FROM payments WHERE gym_id = $1 AND paid_at >= CURRENT_DATE',
    index: 'idx_payments_gym_date',
    targetMs: 0.8,
  },
  {
    id: 'Q3',
    name: 'Churn risk members',
    sql: "SELECT id, name, last_checkin_at FROM members WHERE status = 'active' AND last_checkin_at < NOW() - INTERVAL '45 days'",
    index: 'idx_members_churn_risk',
    targetMs: 1,
  },
  {
    id: 'Q4',
    name: 'Peak hour heatmap (7d)',
    sql: 'SELECT * FROM gym_hourly_stats WHERE gym_id = $1',
    index: 'idx_gym_hourly_stats_key',
    targetMs: 0.3,
  },
  {
    id: 'Q5',
    name: 'Cross-gym revenue comparison',
    sql: "SELECT gym_id, SUM(amount) FROM payments WHERE paid_at >= NOW() - INTERVAL '30 days' GROUP BY gym_id ORDER BY SUM(amount) DESC",
    index: 'idx_payments_date',
    targetMs: 2,
  },
  {
    id: 'Q6',
    name: 'Active anomalies — all gyms',
    sql: 'SELECT * FROM anomalies WHERE resolved = FALSE ORDER BY detected_at DESC',
    index: 'idx_anomalies_active',
    targetMs: 0.3,
  },
];

const VALIDATIONS = [
  { id: 'V1', sql: 'SELECT COUNT(*) FROM gyms', min: 10, max: 10 },
  { id: 'V2', sql: 'SELECT COUNT(*) FROM members', min: 5000, max: 5000 },
  {
    id: 'V3',
    sql: "SELECT COUNT(*) FROM members WHERE status = 'active'",
    min: 4100,
    max: 4400,
  },
  { id: 'V4', sql: 'SELECT COUNT(*) FROM checkins', min: 250000, max: 300000 },
  {
    id: 'V5',
    sql: 'SELECT COUNT(*) FROM checkins WHERE checked_out IS NULL',
    min: 100,
    max: 350,
  },
  { id: 'V6', sql: 'SELECT COUNT(*) FROM payments', min: 5000, max: 6000 },
  {
    id: 'V7',
    sql: "SELECT COUNT(*) FROM members WHERE last_checkin_at < NOW() - INTERVAL '45 days' AND status = 'active'",
    min: 230,
    max: Infinity,
  },
  {
    id: 'V8',
    sql: "SELECT COUNT(*) FROM checkins WHERE gym_id = (SELECT id FROM gyms WHERE name ILIKE '%Bandra%') AND checked_out IS NULL",
    min: 270,
    max: 300,
  },
  {
    id: 'V9',
    sql: "SELECT COUNT(*) FROM checkins WHERE gym_id = (SELECT id FROM gyms WHERE name ILIKE '%Velachery%') AND checked_out IS NULL",
    min: 0,
    max: 0,
  },
  {
    id: 'V10',
    sql: "SELECT SUM(amount) FROM payments WHERE gym_id = (SELECT id FROM gyms WHERE name ILIKE '%Bandra%') AND paid_at >= NOW() - INTERVAL '30 days'",
    min: 350000,
    max: 550000,
  },
];

module.exports = { BENCHMARKS, VALIDATIONS };
