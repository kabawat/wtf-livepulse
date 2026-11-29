const { HttpError } = require('../lib/errors');

const RANGE_DAYS = { '7d': 7, '30d': 30, '90d': 90 };

async function getGyms(db) {
  const { rows } = await db.query(`
    SELECT
      g.id,
      g.name,
      g.city,
      g.capacity::int AS capacity,
      COALESCE(o.cnt, 0)::int AS current_occupancy,
      COALESCE(r.total, 0)::float8 AS today_revenue,
      g.status
    FROM gyms g
    LEFT JOIN (
      SELECT gym_id, COUNT(*) AS cnt
      FROM checkins
      WHERE checked_out IS NULL
      GROUP BY gym_id
    ) o ON o.gym_id = g.id
    LEFT JOIN (
      SELECT gym_id, SUM(amount) AS total
      FROM payments
      WHERE paid_at >= CURRENT_DATE
      GROUP BY gym_id
    ) r ON r.gym_id = g.id
    ORDER BY g.capacity DESC, g.name ASC
  `);
  return rows;
}

async function getGymLive(db, id) {
  const { rows } = await db.query({
    name: 'get_gym_live',
    text: `
    WITH gym AS (
      SELECT id, name, city, capacity::int AS capacity, status
      FROM gyms
      WHERE id = $1
    ),
    occ AS (
      SELECT COUNT(*)::int AS cnt
      FROM checkins
      WHERE gym_id = $1 AND checked_out IS NULL
    ),
    rev AS (
      SELECT COALESCE(SUM(amount), 0)::float8 AS total
      FROM payments
      WHERE gym_id = $1 AND paid_at >= CURRENT_DATE
    ),
    ev AS (
      SELECT * FROM (
        (
          SELECT
            'CHECKIN' AS type,
            c.gym_id,
            g.name AS gym_name,
            m.name AS member_name,
            c.checked_in AS timestamp,
            NULL::float8 AS amount,
            NULL::text AS plan_type
          FROM (
            SELECT gym_id, member_id, checked_in
            FROM checkins
            WHERE gym_id = $1 AND checked_in >= NOW() - INTERVAL '24 hours'
            ORDER BY checked_in DESC
            LIMIT 20
          ) c
          JOIN members m ON m.id = c.member_id
          JOIN gym g ON g.id = c.gym_id
        )
        UNION ALL
        (
          SELECT
            'CHECKOUT' AS type,
            c.gym_id,
            g.name AS gym_name,
            m.name AS member_name,
            c.checked_out AS timestamp,
            NULL::float8 AS amount,
            NULL::text AS plan_type
          FROM (
            SELECT gym_id, member_id, checked_out
            FROM checkins
            WHERE gym_id = $1 AND checked_out >= NOW() - INTERVAL '24 hours' AND checked_out IS NOT NULL
            ORDER BY checked_out DESC
            LIMIT 20
          ) c
          JOIN members m ON m.id = c.member_id
          JOIN gym g ON g.id = c.gym_id
        )
        UNION ALL
        (
          SELECT
            'PAYMENT' AS type,
            p.gym_id,
            g.name AS gym_name,
            m.name AS member_name,
            p.paid_at AS timestamp,
            p.amount::float8 AS amount,
            p.plan_type
          FROM (
            SELECT gym_id, member_id, paid_at, amount, plan_type
            FROM payments
            WHERE gym_id = $1 AND paid_at >= NOW() - INTERVAL '24 hours'
            ORDER BY paid_at DESC
            LIMIT 20
          ) p
          JOIN members m ON m.id = p.member_id
          JOIN gym g ON g.id = p.gym_id
        )
      ) combined
      ORDER BY timestamp DESC
      LIMIT 20
    ),
    anom AS (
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
      JOIN gym g ON g.id = a.gym_id
      WHERE a.gym_id = $1 AND a.resolved = FALSE
      ORDER BY a.detected_at DESC
    )
    SELECT
      g.id,
      g.name,
      g.city,
      g.capacity,
      g.status,
      o.cnt AS current_occupancy,
      ROUND(o.cnt * 100.0 / g.capacity, 1)::float8 AS capacity_pct,
      r.total AS today_revenue,
      COALESCE((SELECT json_agg(e) FROM ev e), '[]'::json) AS recent_events,
      COALESCE((SELECT json_agg(a) FROM anom a), '[]'::json) AS active_anomalies
    FROM gym g
    CROSS JOIN occ o
    CROSS JOIN rev r
    `,
    values: [id],
  });
  if (rows.length === 0) {
    throw new HttpError(404, 'NOT_FOUND', `Gym ${id} not found`);
  }
  return rows[0];
}

async function getGymAnalytics(db, id, dateRange = '30d') {
  const days = RANGE_DAYS[dateRange] ?? 30;
  const { rows } = await db.query(
    `
    WITH gym AS (
      SELECT id FROM gyms WHERE id = $1
    ),
    hm AS (
      SELECT day_of_week, hour_of_day, checkin_count::int AS checkin_count
      FROM gym_hourly_stats
      WHERE gym_id = $1
      ORDER BY day_of_week, hour_of_day
    ),
    plans AS (
      SELECT
        p.plan_type,
        COALESCE(SUM(pay.amount), 0)::float8 AS total_revenue,
        COUNT(pay.id)::int AS payments
      FROM (VALUES ('monthly'), ('quarterly'), ('annual')) AS p(plan_type)
      LEFT JOIN payments pay
        ON pay.plan_type = p.plan_type
        AND pay.gym_id = $1
        AND pay.paid_at >= NOW() - make_interval(days => $2)
      GROUP BY p.plan_type
      ORDER BY CASE p.plan_type WHEN 'monthly' THEN 1 WHEN 'quarterly' THEN 2 ELSE 3 END
    ),
    churn AS (
      SELECT
        id,
        name,
        last_checkin_at,
        FLOOR(EXTRACT(EPOCH FROM (NOW() - last_checkin_at)) / 86400)::int AS days_inactive,
        CASE WHEN last_checkin_at < NOW() - INTERVAL '60 days' THEN 'CRITICAL' ELSE 'HIGH' END AS risk_level
      FROM members
      WHERE gym_id = $1
        AND status = 'active'
        AND last_checkin_at < NOW() - INTERVAL '45 days'
      ORDER BY last_checkin_at ASC
    ),
    ratio AS (
      SELECT
        COUNT(*) FILTER (WHERE payment_type = 'new')::int AS new_cnt,
        COUNT(*) FILTER (WHERE payment_type = 'renewal')::int AS renewal_cnt
      FROM payments
      WHERE gym_id = $1 AND paid_at >= NOW() - INTERVAL '30 days'
    )
    SELECT
      g.id AS gym_id,
      COALESCE((SELECT json_agg(hm) FROM hm), '[]'::json) AS heatmap,
      COALESCE((SELECT json_agg(plans) FROM plans), '[]'::json) AS revenue_by_plan,
      COALESCE((SELECT json_agg(churn) FROM churn), '[]'::json) AS churn_risk,
      r.new_cnt,
      r.renewal_cnt
    FROM gym g
    CROSS JOIN ratio r
    `,
    [id, days],
  );
  if (rows.length === 0) {
    throw new HttpError(404, 'NOT_FOUND', `Gym ${id} not found`);
  }
  const row = rows[0];
  const total = row.new_cnt + row.renewal_cnt;
  const newPct = total > 0 ? Math.round((row.new_cnt * 1000) / total) / 10 : 0;
  const renewalPct = total > 0 ? Math.round((row.renewal_cnt * 1000) / total) / 10 : 0;

  return {
    gym_id: row.gym_id,
    date_range: dateRange,
    heatmap: row.heatmap,
    revenue_by_plan: row.revenue_by_plan,
    churn_risk: row.churn_risk,
    new_vs_renewal: {
      new: row.new_cnt,
      renewal: row.renewal_cnt,
      new_pct: newPct,
      renewal_pct: renewalPct,
    },
  };
}

async function getCrossGymRevenue(db) {
  const { rows } = await db.query({
    name: 'get_cross_gym_revenue',
    text: `
    SELECT
      g.id AS gym_id,
      g.name AS gym_name,
      COALESCE(p.total_revenue, 0)::float8 AS total_revenue,
      RANK() OVER (ORDER BY COALESCE(p.total_revenue, 0) DESC)::int AS rank
    FROM gyms g
    LEFT JOIN (
      SELECT gym_id, SUM(amount) AS total_revenue
      FROM payments
      WHERE paid_at >= NOW() - INTERVAL '30 days'
      GROUP BY gym_id
    ) p ON p.gym_id = g.id
    ORDER BY rank ASC, g.name ASC
    `,
  });
  return rows;
}

async function getRecentEvents(db, limit = 20) {
  const { rows } = await db.query(
    `
    SELECT * FROM (
      (
        SELECT
          'CHECKIN' AS type,
          c.gym_id,
          g.name AS gym_name,
          m.name AS member_name,
          c.checked_in AS timestamp,
          NULL::float8 AS amount,
          NULL::text AS plan_type
        FROM (
          SELECT gym_id, member_id, checked_in
          FROM checkins
          WHERE checked_in >= NOW() - INTERVAL '24 hours'
          ORDER BY checked_in DESC
          LIMIT $1
        ) c
        JOIN members m ON m.id = c.member_id
        JOIN gyms g ON g.id = c.gym_id
      )
      UNION ALL
      (
        SELECT
          'CHECKOUT' AS type,
          c.gym_id,
          g.name AS gym_name,
          m.name AS member_name,
          c.checked_out AS timestamp,
          NULL::float8 AS amount,
          NULL::text AS plan_type
        FROM (
          SELECT gym_id, member_id, checked_out
          FROM checkins
          WHERE checked_out >= NOW() - INTERVAL '24 hours' AND checked_out IS NOT NULL
          ORDER BY checked_out DESC
          LIMIT $1
        ) c
        JOIN members m ON m.id = c.member_id
        JOIN gyms g ON g.id = c.gym_id
      )
      UNION ALL
      (
        SELECT
          'PAYMENT' AS type,
          p.gym_id,
          g.name AS gym_name,
          m.name AS member_name,
          p.paid_at AS timestamp,
          p.amount::float8 AS amount,
          p.plan_type
        FROM (
          SELECT gym_id, member_id, paid_at, amount, plan_type
          FROM payments
          WHERE paid_at >= NOW() - INTERVAL '24 hours'
          ORDER BY paid_at DESC
          LIMIT $1
        ) p
        JOIN members m ON m.id = p.member_id
        JOIN gyms g ON g.id = p.gym_id
      )
    ) combined
    ORDER BY timestamp DESC
    LIMIT $1
    `,
    [limit],
  );
  return rows.map((r) => {
    const ev = {
      type: r.type,
      gym_id: r.gym_id,
      gym_name: r.gym_name,
      member_name: r.member_name,
      timestamp: r.timestamp,
    };
    if (r.amount !== null) ev.amount = r.amount;
    if (r.plan_type !== null) ev.plan_type = r.plan_type;
    return ev;
  });
}

async function refreshHourlyStats(db) {
  await db.query('SELECT refresh_gym_hourly_stats()');
}

module.exports = {
  getGyms,
  getGymLive,
  getGymAnalytics,
  getCrossGymRevenue,
  getRecentEvents,
  refreshHourlyStats,
};
