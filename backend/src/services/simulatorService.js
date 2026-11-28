const { APP_TZ } = require('../lib/time');

const PLAN_PRICES = {
  monthly: { amount: 1499, days: 30 },
  quarterly: { amount: 3999, days: 90 },
  annual: { amount: 11999, days: 365 },
};

const DOW_MULTIPLIERS = {
  0: 0.45, // Sun
  1: 1.0, // Mon
  2: 0.95, // Tue
  3: 0.9, // Wed
  4: 0.95, // Thu
  5: 0.85, // Fri
  6: 0.7, // Sat
};

const DOW_NAMES = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

function getIstParts(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: APP_TZ,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const hour = Number(map.hour) % 24;
  const minute = Number(map.minute);
  const dow = DOW_NAMES[map.weekday] ?? 1;
  return { hour, minute, dow };
}

function hourMultiplier(hour, minute = 0) {
  const hm = hour * 60 + minute;
  if (hm < 330) return 0.0; // 00:00 - 05:29
  if (hm < 420) return 0.6; // 05:30 - 06:59
  if (hm < 600) return 1.0; // 07:00 - 09:59
  if (hm < 720) return 0.4; // 10:00 - 11:59
  if (hm < 840) return 0.3; // 12:00 - 13:59
  if (hm < 1020) return 0.2; // 14:00 - 16:59
  if (hm < 1260) return 0.9; // 17:00 - 20:59
  if (hm <= 1350) return 0.35; // 21:00 - 22:30
  return 0.0; // 22:31 - 23:59
}

function dowMultiplier(dow) {
  return DOW_MULTIPLIERS[dow] ?? 0.85;
}

function parseTimeMin(timeStr) {
  const [h, m] = String(timeStr).split(':').map(Number);
  return h * 60 + m;
}

function binomial(n, p, rng = Math.random) {
  let k = 0;
  for (let i = 0; i < n; i += 1) {
    if (rng() < p) k += 1;
  }
  return k;
}

function planTick({ gyms, now = new Date(), speed = 1, rng = Math.random }) {
  const { hour, minute, dow } = getIstParts(now);
  const hm = hour * 60 + minute;
  const rawWeight = hourMultiplier(hour, minute) * dowMultiplier(dow);
  const weight = Math.max(0.05, rawWeight);

  const openGyms = gyms.filter((g) => {
    if (g.status !== 'active') return false;
    const open = parseTimeMin(g.opens_at);
    const close = parseTimeMin(g.closes_at);
    return hm >= open && hm < close;
  });

  const activeGyms = gyms.filter((g) => g.status === 'active');
  const poolGyms = openGyms.length > 0 ? openGyms : activeGyms;

  const checkinCount = poolGyms.length > 0 ? speed * (1 + binomial(3, weight, rng)) : 0;
  const checkoutCount = speed * (1 + binomial(3, weight, rng));
  const doPayment = poolGyms.length > 0 && rng() < Math.min(1, 0.25 * speed);

  return {
    weight,
    poolGyms,
    checkinCount,
    checkoutCount,
    doPayment,
  };
}

function pickWeighted(items, weightFn, rng = Math.random) {
  let total = 0;
  for (const item of items) total += Math.max(0, weightFn(item));
  if (total <= 0) return items[Math.floor(rng() * items.length)];
  let r = rng() * total;
  for (const item of items) {
    r -= Math.max(0, weightFn(item));
    if (r <= 0) return item;
  }
  return items[items.length - 1];
}

function createSimulatorService({ db, broadcast }) {
  let status = 'paused';
  let speed = 1;
  let runningTick = false;
  let epoch = 0;

  function getStatus() {
    return { status, speed };
  }

  function start(newSpeed) {
    speed = newSpeed;
    status = 'running';
    return { status, speed };
  }

  function stop() {
    status = 'paused';
    return { status };
  }

  // Every client learns that each gym is now empty: one CHECKOUT_EVENT per gym that had open sessions.
  async function reset() {
    epoch += 1;
    status = 'paused';
    const { rows } = await db.query(`
      WITH closed AS (
        UPDATE checkins SET checked_out = NOW() WHERE checked_out IS NULL
        RETURNING gym_id, member_id, checked_out
      )
      SELECT DISTINCT ON (c.gym_id) c.gym_id, m.name AS member_name, c.checked_out
      FROM closed c
      JOIN members m ON m.id = c.member_id
      ORDER BY c.gym_id
    `);
    for (const row of rows) {
      broadcast({
        type: 'CHECKOUT_EVENT',
        gym_id: row.gym_id,
        member_name: row.member_name,
        timestamp: row.checked_out,
        current_occupancy: 0,
        capacity_pct: 0,
      });
    }
    return { status: 'reset' };
  }

  async function tick() {
    if (status !== 'running' || runningTick) return null;
    runningTick = true;
    const tickEpoch = epoch;
    const client = await db.connect();

    try {
      await client.query('BEGIN');

      const { rows: gyms } = await client.query(`
        SELECT
          g.id,
          g.name,
          g.capacity::int AS capacity,
          g.status,
          g.opens_at,
          g.closes_at,
          COALESCE(o.cnt, 0)::int AS current_occupancy,
          COALESCE(mc.cnt, 1)::int AS member_share
        FROM gyms g
        LEFT JOIN (
          SELECT gym_id, COUNT(*) AS cnt FROM checkins WHERE checked_out IS NULL GROUP BY gym_id
        ) o ON o.gym_id = g.id
        LEFT JOIN (
          SELECT gym_id, COUNT(*) AS cnt FROM members WHERE status = 'active' GROUP BY gym_id
        ) mc ON mc.gym_id = g.id
      `);

      const plan = planTick({ gyms, now: new Date(), speed });
      const events = [];
      const touchedGyms = new Set();

      // 1. Check-ins
      if (plan.checkinCount > 0 && plan.poolGyms.length > 0) {
        const targetGyms = new Map();
        for (let i = 0; i < plan.checkinCount; i += 1) {
          const g = pickWeighted(plan.poolGyms, (x) => x.member_share);
          targetGyms.set(g.id, (targetGyms.get(g.id) || 0) + 1);
        }

        const { rows: pickedMembers } = await client.query(
          `
          SELECT m.id, m.name, m.gym_id
          FROM UNNEST($1::uuid[], $2::int[]) AS t(gym_id, needed)
          CROSS JOIN LATERAL (
            SELECT m.id, m.name, m.gym_id
            FROM members m
            WHERE m.gym_id = t.gym_id
              AND m.status = 'active'
              AND m.last_checkin_at >= NOW() - INTERVAL '45 days'
              AND NOT EXISTS (
                SELECT 1 FROM checkins c WHERE c.member_id = m.id AND c.checked_out IS NULL
              )
            ORDER BY random()
            LIMIT t.needed
          ) m
          `,
          [[...targetGyms.keys()], [...targetGyms.values()]],
        );

        if (pickedMembers.length > 0) {
          const memberIds = pickedMembers.map((m) => m.id);
          const gymIds = pickedMembers.map((m) => m.gym_id);
          const { rows: inserted } = await client.query(
            `
            INSERT INTO checkins (member_id, gym_id, checked_in)
            SELECT m_id, g_id, NOW()
            FROM UNNEST($1::uuid[], $2::uuid[]) AS t(m_id, g_id)
            ON CONFLICT (member_id) WHERE checked_out IS NULL DO NOTHING
            RETURNING member_id, gym_id, checked_in
            `,
            [memberIds, gymIds],
          );
          if (inserted.length > 0) {
            await client.query(
              `
              UPDATE members m
              SET last_checkin_at = v.ts
              FROM UNNEST($1::uuid[], $2::timestamptz[]) AS v(id, ts)
              WHERE m.id = v.id
              `,
              [inserted.map((r) => r.member_id), inserted.map((r) => r.checked_in)],
            );
            const nameById = new Map(pickedMembers.map((m) => [m.id, m.name]));
            for (const row of inserted) {
              touchedGyms.add(row.gym_id);
              events.push({
                type: 'CHECKIN_EVENT',
                gym_id: row.gym_id,
                member_name: nameById.get(row.member_id),
                timestamp: row.checked_in,
              });
            }
          }
        }
      }

      // 2. Check-outs (oldest open sessions weighted by open count)
      const gymsWithOpen = gyms.filter((g) => g.current_occupancy > 0);
      if (plan.checkoutCount > 0 && gymsWithOpen.length > 0) {
        const outByGym = new Map();
        for (let i = 0; i < plan.checkoutCount; i += 1) {
          const g = pickWeighted(gymsWithOpen, (x) => x.current_occupancy);
          outByGym.set(g.id, (outByGym.get(g.id) || 0) + 1);
        }

        const { rows: closed } = await client.query(
          `
          WITH target AS (
            SELECT o.id, o.member_id
            FROM UNNEST($1::uuid[], $2::int[]) AS t(gym_id, needed)
            CROSS JOIN LATERAL (
              SELECT id, member_id
              FROM checkins
              WHERE gym_id = t.gym_id AND checked_out IS NULL
              ORDER BY checked_in ASC
              LIMIT t.needed
              FOR UPDATE SKIP LOCKED
            ) o
          )
          UPDATE checkins c
          SET checked_out = GREATEST(NOW(), c.checked_in)
          FROM target t
          JOIN members m ON m.id = t.member_id
          WHERE c.id = t.id
          RETURNING c.gym_id, m.name AS member_name, c.checked_out
          `,
          [[...outByGym.keys()], [...outByGym.values()]],
        );
        for (const row of closed) {
          touchedGyms.add(row.gym_id);
          events.push({
            type: 'CHECKOUT_EVENT',
            gym_id: row.gym_id,
            member_name: row.member_name,
            timestamp: row.checked_out,
          });
        }
      }

      // 3. Optional renewal payment
      if (plan.doPayment && plan.poolGyms.length > 0) {
        const g = pickWeighted(plan.poolGyms, (x) => x.member_share);
        const { rows: payMembers } = await client.query(
          `
          SELECT id, name, plan_type
          FROM members
          WHERE gym_id = $1 AND status = 'active'
          ORDER BY random()
          LIMIT 1
          `,
          [g.id],
        );
        if (payMembers.length > 0) {
          const pm = payMembers[0];
          const spec = PLAN_PRICES[pm.plan_type] || PLAN_PRICES.monthly;
          const { rows: paid } = await client.query(
            `
            INSERT INTO payments (member_id, gym_id, amount, plan_type, payment_type, paid_at)
            VALUES ($1, $2, $3, $4, 'renewal', NOW())
            RETURNING amount::float8 AS amount, plan_type, paid_at
            `,
            [pm.id, g.id, spec.amount, pm.plan_type],
          );
          await client.query(
            `
            UPDATE members
            SET plan_expires_at = GREATEST(plan_expires_at, NOW()) + make_interval(days => $2)
            WHERE id = $1
            `,
            [pm.id, spec.days],
          );
          touchedGyms.add(g.id);
          events.push({
            type: 'PAYMENT_EVENT',
            gym_id: g.id,
            amount: paid[0].amount,
            plan_type: paid[0].plan_type,
            member_name: pm.name,
            timestamp: paid[0].paid_at,
          });
        }
      }

      // 4. Read post-commit occupancy & today's revenue for touched gyms
      const statsByGym = new Map();
      if (touchedGyms.size > 0) {
        const ids = Array.from(touchedGyms);
        const { rows: stats } = await client.query(
          `
          SELECT
            g.id AS gym_id,
            g.capacity::int AS capacity,
            COALESCE(o.cnt, 0)::int AS current_occupancy,
            COALESCE(r.total, 0)::float8 AS today_total
          FROM gyms g
          LEFT JOIN (
            SELECT gym_id, COUNT(*) AS cnt
            FROM checkins
            WHERE gym_id = ANY($1::uuid[]) AND checked_out IS NULL
            GROUP BY gym_id
          ) o ON o.gym_id = g.id
          LEFT JOIN (
            SELECT gym_id, SUM(amount) AS total
            FROM payments
            WHERE gym_id = ANY($1::uuid[]) AND paid_at >= CURRENT_DATE
            GROUP BY gym_id
          ) r ON r.gym_id = g.id
          WHERE g.id = ANY($1::uuid[])
          `,
          [ids],
        );
        for (const s of stats) {
          statsByGym.set(s.gym_id, {
            current_occupancy: s.current_occupancy,
            capacity_pct: Math.round((s.current_occupancy * 1000) / s.capacity) / 10,
            today_total: s.today_total,
          });
        }
      }

      // If reset() happened while this tick was in flight, roll back so reset stays clean
      if (tickEpoch !== epoch || status !== 'running') {
        await client.query('ROLLBACK');
        return null;
      }

      await client.query('COMMIT');

      for (const ev of events) {
        const s = statsByGym.get(ev.gym_id);
        if (ev.type === 'PAYMENT_EVENT') {
          broadcast({
            type: 'PAYMENT_EVENT',
            gym_id: ev.gym_id,
            amount: ev.amount,
            plan_type: ev.plan_type,
            member_name: ev.member_name,
            today_total: s ? s.today_total : ev.amount,
            timestamp: ev.timestamp,
          });
        } else {
          broadcast({
            type: ev.type,
            gym_id: ev.gym_id,
            member_name: ev.member_name,
            timestamp: ev.timestamp,
            current_occupancy: s ? s.current_occupancy : 0,
            capacity_pct: s ? s.capacity_pct : 0,
          });
        }
      }
      return { events: events.length };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
      runningTick = false;
    }
  }

  return {
    getStatus,
    start,
    stop,
    reset,
    tick,
  };
}

module.exports = {
  hourMultiplier,
  dowMultiplier,
  planTick,
  createSimulatorService,
};
