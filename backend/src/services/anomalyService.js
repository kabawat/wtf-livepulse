const { HttpError } = require('../lib/errors');

function evaluate(metrics) {
  const create = [];
  const resolve = [];

  for (const m of metrics) {
    const openByType = m.open_anomalies || {};

    // 1. zero_checkins (warning)
    const openZero = openByType.zero_checkins;
    const isOpenHours = m.status === 'active' && m.in_operating_hours;
    if (!openZero && isOpenHours && !m.has_recent_checkin) {
      create.push({
        gym_id: m.gym_id,
        type: 'zero_checkins',
        severity: 'warning',
        message: `No check-ins recorded in the last 2 hours at ${m.gym_name}`,
      });
    } else if (
      openZero &&
      m.latest_checkin_at &&
      new Date(m.latest_checkin_at) > new Date(openZero.detected_at)
    ) {
      resolve.push(openZero.id);
    }

    // 2. capacity_breach (critical) — >90% fire, <85% auto-resolve
    const openCap = openByType.capacity_breach;
    const pct = m.capacity > 0 ? (m.current_occupancy / m.capacity) * 100 : 0;
    if (!openCap && pct > 90) {
      create.push({
        gym_id: m.gym_id,
        type: 'capacity_breach',
        severity: 'critical',
        message: `Capacity breach at ${m.gym_name}: ${m.current_occupancy}/${m.capacity} (${pct.toFixed(1)}%)`,
      });
    } else if (openCap && pct < 85) {
      resolve.push(openCap.id);
    }

    // 3. revenue_drop (warning) — today <= 70% of the same weekday last week; resolve at >= 80%
    const openRev = openByType.revenue_drop;
    if (!openRev && m.baseline_revenue > 0 && 10 * m.today_revenue <= 7 * m.baseline_revenue) {
      const dropPct = Math.round((1 - m.today_revenue / m.baseline_revenue) * 100);
      create.push({
        gym_id: m.gym_id,
        type: 'revenue_drop',
        severity: 'warning',
        message: `Revenue drop of ${dropPct}% at ${m.gym_name} (₹${Math.round(m.today_revenue)} vs ₹${Math.round(m.baseline_revenue)} last week)`,
      });
    } else if (openRev && 10 * m.today_revenue >= 8 * m.baseline_revenue) {
      resolve.push(openRev.id);
    }
  }

  return { create, resolve };
}

async function getAnomalies(db, { gym_id, severity, include_resolved = false } = {}) {
  const conditions = [];
  const params = [];

  if (include_resolved) {
    conditions.push("(a.resolved = FALSE OR a.resolved_at >= NOW() - INTERVAL '24 hours')");
  } else {
    conditions.push('a.resolved = FALSE');
  }

  if (gym_id) {
    params.push(gym_id);
    conditions.push(`a.gym_id = $${params.length}`);
  }
  if (severity) {
    params.push(severity);
    conditions.push(`a.severity = $${params.length}`);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const { rows } = await db.query(
    `
    SELECT
      a.id,
      a.gym_id,
      g.name AS gym_name,
      a.type,
      a.severity,
      a.message,
      a.resolved,
      a.dismissed,
      a.detected_at,
      a.resolved_at
    FROM anomalies a
    JOIN gyms g ON g.id = a.gym_id
    ${where}
    ORDER BY a.detected_at DESC
    `,
    params,
  );
  return rows;
}

async function dismissAnomaly(db, id) {
  const { rows } = await db.query(
    `
    SELECT
      a.id,
      a.gym_id,
      g.name AS gym_name,
      a.type,
      a.severity,
      a.message,
      a.resolved,
      a.dismissed,
      a.detected_at,
      a.resolved_at
    FROM anomalies a
    JOIN gyms g ON g.id = a.gym_id
    WHERE a.id = $1
    `,
    [id],
  );
  if (rows.length === 0) {
    throw new HttpError(404, 'NOT_FOUND', `Anomaly ${id} not found`);
  }
  const anomaly = rows[0];
  if (anomaly.severity === 'critical') {
    throw new HttpError(403, 'FORBIDDEN', 'Critical anomalies cannot be dismissed');
  }
  if (!anomaly.dismissed) {
    await db.query('UPDATE anomalies SET dismissed = TRUE WHERE id = $1', [id]);
    anomaly.dismissed = true;
  }
  return anomaly;
}

async function runDetectionCycle(db) {
  const { rows: metrics } = await db.query(`
    SELECT
      g.id AS gym_id,
      g.name AS gym_name,
      g.status,
      g.capacity::int AS capacity,
      (LOCALTIME >= g.opens_at AND LOCALTIME < g.closes_at) AS in_operating_hours,
      COALESCE(occ.cnt, 0)::int AS current_occupancy,
      (lc.latest_checkin_at IS NOT NULL AND lc.latest_checkin_at > NOW() - INTERVAL '2 hours') AS has_recent_checkin,
      lc.latest_checkin_at,
      COALESCE(rev.today_total, 0)::float8 AS today_revenue,
      COALESCE(base.baseline_total, 0)::float8 AS baseline_revenue,
      COALESCE(oa.open_map, '{}'::jsonb) AS open_anomalies
    FROM gyms g
    LEFT JOIN (
      SELECT gym_id, COUNT(*) AS cnt
      FROM checkins
      WHERE checked_out IS NULL
      GROUP BY gym_id
    ) occ ON occ.gym_id = g.id
    LEFT JOIN (
      SELECT gym_id, MAX(checked_in) AS latest_checkin_at
      FROM checkins
      WHERE checked_in >= NOW() - INTERVAL '3 hours'
      GROUP BY gym_id
    ) lc ON lc.gym_id = g.id
    LEFT JOIN (
      SELECT gym_id, SUM(amount) AS today_total
      FROM payments
      WHERE paid_at >= CURRENT_DATE
      GROUP BY gym_id
    ) rev ON rev.gym_id = g.id
    LEFT JOIN (
      SELECT gym_id, SUM(amount) AS baseline_total
      FROM payments
      WHERE paid_at >= CURRENT_DATE - 7 AND paid_at < NOW() - INTERVAL '7 days'
      GROUP BY gym_id
    ) base ON base.gym_id = g.id
    LEFT JOIN (
      SELECT
        gym_id,
        jsonb_object_agg(type, jsonb_build_object('id', id, 'detected_at', detected_at)) AS open_map
      FROM anomalies
      WHERE resolved = FALSE
      GROUP BY gym_id
    ) oa ON oa.gym_id = g.id
  `);

  const { create, resolve } = evaluate(metrics);
  if (create.length === 0 && resolve.length === 0) {
    return { created: 0, resolved: 0 };
  }

  const client = await db.connect();
  try {
    await client.query('BEGIN');
    let created = 0;
    let resolved = 0;

    if (create.length > 0) {
      const gymIds = create.map((c) => c.gym_id);
      const types = create.map((c) => c.type);
      const severities = create.map((c) => c.severity);
      const messages = create.map((c) => c.message);
      const res = await client.query(
        `
        INSERT INTO anomalies (gym_id, type, severity, message)
        SELECT * FROM UNNEST($1::uuid[], $2::text[], $3::text[], $4::text[])
        ON CONFLICT (gym_id, type) WHERE resolved = FALSE DO NOTHING
        `,
        [gymIds, types, severities, messages],
      );
      created = res.rowCount;
    }

    if (resolve.length > 0) {
      const res = await client.query(
        `
        UPDATE anomalies
        SET resolved = TRUE, resolved_at = NOW()
        WHERE id = ANY($1::uuid[]) AND resolved = FALSE
        `,
        [resolve],
      );
      resolved = res.rowCount;
    }

    await client.query('COMMIT');
    return { created, resolved };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  evaluate,
  getAnomalies,
  dismissAnomaly,
  runDetectionCycle,
};
