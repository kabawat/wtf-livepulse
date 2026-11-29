const fs = require('fs');
const path = require('path');
const { Client } = require('pg');
const { pool } = require('../../src/db/pool');
const { BENCHMARKS, VALIDATIONS } = require('../../src/db/specQueries');

const MIGRATIONS = path.join(__dirname, '../../src/db/migrations');

afterAll(() => pool.end());

async function withTx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    return await fn(client);
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
}

async function pgError(client, sql, params = []) {
  await client.query('SAVEPOINT probe');
  try {
    await client.query(sql, params);
    return null;
  } catch (err) {
    return err.code;
  } finally {
    await client.query('ROLLBACK TO SAVEPOINT probe');
  }
}

async function addGym(client, name = `Test Gym ${Math.random()}`) {
  const { rows } = await client.query(
    'INSERT INTO gyms (name, city, capacity) VALUES ($1, $2, 100) RETURNING id',
    [name, 'Test City'],
  );
  return rows[0].id;
}

async function addMember(client, gymId, email = null) {
  const { rows } = await client.query(
    `INSERT INTO members (gym_id, name, email, plan_type, plan_expires_at)
     VALUES ($1, 'Test Member', $2, 'monthly', NOW() + INTERVAL '30 days') RETURNING id`,
    [gymId, email],
  );
  return rows[0].id;
}

function planIndexes(node, found = { indexes: new Set(), seqScans: [] }) {
  if (node['Index Name']) found.indexes.add(node['Index Name']);
  if (node['Node Type'] === 'Seq Scan') found.seqScans.push(node['Relation Name']);
  for (const child of node.Plans || []) planIndexes(child, found);
  return found;
}

describe('tables and columns', () => {
  const expected = {
    gyms: 'id:uuid:NO address:text:YES capacity:int4:NO city:text:NO closes_at:time:NO created_at:timestamptz:NO name:text:NO opens_at:time:NO status:text:NO updated_at:timestamptz:NO',
    members:
      'id:uuid:NO created_at:timestamptz:NO email:text:YES gym_id:uuid:NO joined_at:timestamptz:NO last_checkin_at:timestamptz:YES member_type:text:NO name:text:NO phone:text:YES plan_expires_at:timestamptz:NO plan_type:text:NO status:text:NO',
    checkins:
      'id:int8:NO checked_in:timestamptz:NO checked_out:timestamptz:YES duration_min:int4:YES gym_id:uuid:NO member_id:uuid:NO',
    payments:
      'id:uuid:NO amount:numeric:NO gym_id:uuid:NO member_id:uuid:NO notes:text:YES paid_at:timestamptz:NO payment_type:text:NO plan_type:text:NO',
    anomalies:
      'id:uuid:NO detected_at:timestamptz:NO dismissed:bool:NO gym_id:uuid:NO message:text:NO resolved:bool:NO resolved_at:timestamptz:YES severity:text:NO type:text:NO',
  };

  test.each(Object.keys(expected))(
    '%s has the prescribed columns, types and nullability',
    async (table) => {
      const { rows } = await pool.query(
        `SELECT column_name, udt_name, is_nullable FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = $1
       ORDER BY column_name <> 'id', column_name`,
        [table],
      );
      expect(rows.map((r) => `${r.column_name}:${r.udt_name}:${r.is_nullable}`).join(' ')).toBe(
        expected[table],
      );
    },
  );

  test('UUID keys use gen_random_uuid(), amount is NUMERIC(10,2), duration_min is generated', async () => {
    const { rows } = await pool.query(
      `SELECT table_name, column_name, column_default, numeric_precision, numeric_scale, is_generated
       FROM information_schema.columns WHERE table_schema = 'public'
         AND (column_name = 'id' OR column_name IN ('amount', 'duration_min'))`,
    );
    const col = (t, c) => rows.find((r) => r.table_name === t && r.column_name === c);
    for (const t of ['gyms', 'members', 'payments', 'anomalies']) {
      expect(col(t, 'id').column_default).toBe('gen_random_uuid()');
    }
    expect(col('checkins', 'id').column_default).toMatch(/^nextval/);
    expect(col('payments', 'amount')).toMatchObject({ numeric_precision: 10, numeric_scale: 2 });
    expect(col('checkins', 'duration_min').is_generated).toBe('ALWAYS');
  });

  test('foreign keys and delete rules match the spec', async () => {
    const { rows } = await pool.query(
      `SELECT conrelid::regclass || '.' || a.attname || '->' || confrelid::regclass || ':' || confdeltype::text AS fk
       FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
       WHERE contype = 'f' ORDER BY 1`,
    );
    expect(rows.map((r) => r.fk)).toEqual([
      'anomalies.gym_id->gyms:c',
      'checkins.gym_id->gyms:c',
      'checkins.member_id->members:c',
      'members.gym_id->gyms:r',
      'payments.gym_id->gyms:c',
      'payments.member_id->members:c',
    ]);
  });
});

describe('indexes', () => {
  test('exactly the planned indexes exist, with the intended definitions', async () => {
    const { rows } = await pool.query(
      "SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' ORDER BY indexname",
    );
    const defs = Object.fromEntries(
      rows.map((r) => [r.indexname, r.indexdef.replace(/^.* USING /, '')]),
    );
    expect(defs).toEqual({
      anomalies_pkey: 'btree (id)',
      checkins_pkey: 'btree (id)',
      gyms_pkey: 'btree (id)',
      members_pkey: 'btree (id)',
      payments_pkey: 'btree (id)',
      schema_migrations_pkey: 'btree (name)',
      uq_gyms_name: 'btree (name)',
      uq_members_email: 'btree (email)',
      idx_members_churn_risk: "btree (last_checkin_at) WHERE (status = 'active'::text)",
      idx_members_gym_id: 'btree (gym_id)',
      idx_checkins_time_brin: 'brin (checked_in)',
      idx_checkins_checked_in_desc: 'btree (checked_in DESC)',
      idx_checkins_checked_out_desc: 'btree (checked_out DESC) WHERE (checked_out IS NOT NULL)',
      idx_checkins_live_occupancy: 'btree (gym_id, checked_out) WHERE (checked_out IS NULL)',
      idx_checkins_gym_checked_in: 'btree (gym_id, checked_in DESC)',
      idx_checkins_gym_checked_out:
        'btree (gym_id, checked_out DESC) WHERE (checked_out IS NOT NULL)',
      idx_checkins_member: 'btree (member_id, checked_in DESC)',
      uq_checkins_open_member: 'btree (member_id) WHERE (checked_out IS NULL)',
      idx_payments_gym_date: 'btree (gym_id, paid_at DESC) INCLUDE (amount)',
      idx_payments_date: 'btree (paid_at DESC) INCLUDE (gym_id, amount)',
      idx_anomalies_active: 'btree (gym_id, detected_at DESC) WHERE (resolved = false)',
      uq_anomalies_open: 'btree (gym_id, type) WHERE (resolved = false)',
      idx_gym_hourly_stats_key: 'btree (gym_id, day_of_week, hour_of_day)',
    });
  });

  test.each(BENCHMARKS.map((b) => [b.id, b]))(
    '%s can use its prescribed index and never seq-scans checkins/payments',
    (id, bench) =>
      withTx(async (client) => {
        await client.query('SET LOCAL enable_seqscan = off');
        const gymId = await addGym(client);
        const params = bench.sql.includes('$1') ? [gymId] : [];
        const { rows } = await client.query(`EXPLAIN (FORMAT JSON) ${bench.sql}`, params);
        const found = planIndexes(rows[0]['QUERY PLAN'][0].Plan);
        expect([...found.indexes]).toContain(bench.index);
        expect(found.seqScans.filter((r) => r === 'checkins' || r === 'payments')).toEqual([]);
      }),
  );

  test.each(VALIDATIONS.map((v) => [v.id, v.sql]))(
    '%s validation query runs against the schema',
    async (id, sql) => {
      const { rows } = await pool.query(sql);
      expect(rows).toHaveLength(1);
    },
  );
});

describe('constraints', () => {
  test('gyms: capacity, status, hours and unique name', () =>
    withTx(async (client) => {
      await addGym(client, 'Unique Gym');
      expect(
        await pgError(
          client,
          "INSERT INTO gyms (name, city, capacity) VALUES ('Unique Gym', 'X', 10)",
        ),
      ).toBe('23505');
      expect(
        await pgError(client, "INSERT INTO gyms (name, city, capacity) VALUES ('A', 'X', 0)"),
      ).toBe('23514');
      expect(
        await pgError(
          client,
          "INSERT INTO gyms (name, city, capacity, status) VALUES ('B', 'X', 10, 'closed')",
        ),
      ).toBe('23514');
      expect(
        await pgError(
          client,
          "INSERT INTO gyms (name, city, capacity, opens_at, closes_at) VALUES ('C', 'X', 10, '22:00', '06:00')",
        ),
      ).toBe('23514');
    }));

  test('members: plan and status enums, unique email, RESTRICT on gym delete', () =>
    withTx(async (client) => {
      const gymId = await addGym(client);
      await addMember(client, gymId, 'dup@example.com');
      expect(
        await pgError(
          client,
          "INSERT INTO members (gym_id, name, email, plan_type, plan_expires_at) VALUES ($1, 'X', 'dup@example.com', 'monthly', NOW())",
          [gymId],
        ),
      ).toBe('23505');
      expect(
        await pgError(
          client,
          "INSERT INTO members (gym_id, name, plan_type, plan_expires_at) VALUES ($1, 'X', 'weekly', NOW())",
          [gymId],
        ),
      ).toBe('23514');
      expect(
        await pgError(
          client,
          "INSERT INTO members (gym_id, name, plan_type, status, plan_expires_at) VALUES ($1, 'X', 'annual', 'gone', NOW())",
          [gymId],
        ),
      ).toBe('23514');
      expect(await pgError(client, 'DELETE FROM gyms WHERE id = $1', [gymId])).toBe('23503');
    }));

  test('checkins: one open session per member, checkout after checkin, generated duration', () =>
    withTx(async (client) => {
      const gymId = await addGym(client);
      const memberId = await addMember(client, gymId);
      const open = 'INSERT INTO checkins (member_id, gym_id) VALUES ($1, $2) RETURNING id';
      const { rows } = await client.query(open, [memberId, gymId]);
      expect(await pgError(client, open, [memberId, gymId])).toBe('23505');
      await client.query(
        "UPDATE checkins SET checked_in = NOW() - INTERVAL '61 minutes', checked_out = NOW() WHERE id = $1",
        [rows[0].id],
      );
      await client.query(open, [memberId, gymId]);
      const { rows: done } = await client.query('SELECT duration_min FROM checkins WHERE id = $1', [
        rows[0].id,
      ]);
      expect(done[0].duration_min).toBe(61);
      expect(
        await pgError(
          client,
          "INSERT INTO checkins (member_id, gym_id, checked_in, checked_out) VALUES ($1, $2, NOW(), NOW() - INTERVAL '1 minute')",
          [memberId, gymId],
        ),
      ).toBe('23514');
    }));

  test('payments: positive amount, plan and payment type enums, cascade from member', () =>
    withTx(async (client) => {
      const gymId = await addGym(client);
      const memberId = await addMember(client, gymId);
      const sql =
        'INSERT INTO payments (member_id, gym_id, amount, plan_type, payment_type) VALUES ($1, $2, $3, $4, $5)';
      await client.query(sql, [memberId, gymId, 1499, 'monthly', 'new']);
      expect(await pgError(client, sql, [memberId, gymId, 0, 'monthly', 'new'])).toBe('23514');
      expect(await pgError(client, sql, [memberId, gymId, 100, 'weekly', 'new'])).toBe('23514');
      expect(await pgError(client, sql, [memberId, gymId, 100, 'monthly', 'upgrade'])).toBe(
        '23514',
      );
      await client.query('INSERT INTO checkins (member_id, gym_id) VALUES ($1, $2)', [
        memberId,
        gymId,
      ]);
      await client.query('DELETE FROM members WHERE id = $1', [memberId]);
      const { rows } = await client.query(
        'SELECT (SELECT count(*) FROM payments WHERE member_id = $1) + (SELECT count(*) FROM checkins WHERE member_id = $1) AS n',
        [memberId],
      );
      expect(Number(rows[0].n)).toBe(0);
    }));

  test('anomalies: one open per gym and type, consistent resolution, only warnings dismissable', () =>
    withTx(async (client) => {
      const gymId = await addGym(client);
      const insert =
        "INSERT INTO anomalies (gym_id, type, severity, message) VALUES ($1, $2, $3, 'm') RETURNING id";
      const { rows } = await client.query(insert, [gymId, 'capacity_breach', 'critical']);
      expect(await pgError(client, insert, [gymId, 'capacity_breach', 'critical'])).toBe('23505');
      expect(
        await pgError(client, 'UPDATE anomalies SET dismissed = TRUE WHERE id = $1', [rows[0].id]),
      ).toBe('23514');
      expect(
        await pgError(client, 'UPDATE anomalies SET resolved = TRUE WHERE id = $1', [rows[0].id]),
      ).toBe('23514');
      await client.query(
        'UPDATE anomalies SET resolved = TRUE, resolved_at = NOW() WHERE id = $1',
        [rows[0].id],
      );
      await client.query(insert, [gymId, 'capacity_breach', 'critical']);
      expect(await pgError(client, insert, [gymId, 'membership_spike', 'warning'])).toBe('23514');
      expect(await pgError(client, insert, [gymId, 'revenue_drop', 'info'])).toBe('23514');
    }));
});

describe('materialized view and time zone', () => {
  test('gym_hourly_stats exists, is populated and refreshes on both paths', () =>
    withTx(async (client) => {
      const { rows } = await client.query(
        "SELECT ispopulated FROM pg_matviews WHERE matviewname = 'gym_hourly_stats'",
      );
      expect(rows).toEqual([{ ispopulated: true }]);
      await client.query('SELECT refresh_gym_hourly_stats()');
      await client.query('REFRESH MATERIALIZED VIEW gym_hourly_stats WITH NO DATA');
      await client.query('SELECT refresh_gym_hourly_stats()');
      const { rows: after } = await client.query(
        "SELECT relispopulated FROM pg_class WHERE oid = 'gym_hourly_stats'::regclass",
      );
      expect(after[0].relispopulated).toBe(true);
    }));

  test('dates and heatmap buckets are computed in Asia/Kolkata', () =>
    withTx(async (client) => {
      const gymId = await addGym(client);
      const memberId = await addMember(client, gymId);
      const { rows: ins } = await client.query(
        `INSERT INTO checkins (member_id, gym_id, checked_in, checked_out)
         VALUES ($1, $2, date_trunc('hour', NOW()) - INTERVAL '1 day' + INTERVAL '17 minutes', NOW())
         RETURNING EXTRACT(DOW FROM checked_in AT TIME ZONE 'Asia/Kolkata')::int AS dow,
                   EXTRACT(HOUR FROM checked_in AT TIME ZONE 'Asia/Kolkata')::int AS hour`,
        [memberId, gymId],
      );
      await client.query('REFRESH MATERIALIZED VIEW gym_hourly_stats');
      const { rows } = await client.query(
        'SELECT day_of_week AS dow, hour_of_day AS hour, checkin_count::int AS n FROM gym_hourly_stats WHERE gym_id = $1',
        [gymId],
      );
      expect(rows).toEqual([{ ...ins[0], n: 1 }]);
      const { rows: today } = await client.query(
        "SELECT CURRENT_DATE = (NOW() AT TIME ZONE 'Asia/Kolkata')::date AS ist, current_setting('TimeZone') AS tz",
      );
      expect(today[0]).toEqual({ ist: true, tz: 'Asia/Kolkata' });
    }));
});

describe('triggers', () => {
  test('anomaly detection and resolution notify on commit; other updates do not', async () => {
    const listener = new Client({ connectionString: process.env.DATABASE_URL });
    await listener.connect();
    const events = [];
    listener.on('notification', (n) => events.push(JSON.parse(n.payload)));
    await listener.query('LISTEN anomaly');
    const client = await pool.connect();
    let gymId;
    try {
      gymId = await addGym(client);
      const { rows } = await client.query(
        "INSERT INTO anomalies (gym_id, type, severity, message) VALUES ($1, 'revenue_drop', 'warning', 'm') RETURNING id",
        [gymId],
      );
      const id = rows[0].id;
      await client.query('UPDATE anomalies SET dismissed = TRUE WHERE id = $1', [id]);
      await client.query(
        'UPDATE anomalies SET resolved = TRUE, resolved_at = NOW() WHERE id = $1',
        [id],
      );
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(events).toEqual([
        { id, event: 'detected' },
        { id, event: 'resolved' },
      ]);
    } finally {
      if (gymId) await client.query('DELETE FROM gyms WHERE id = $1', [gymId]);
      client.release();
      await listener.end();
    }
  });

  test('gyms.updated_at is maintained on update', () =>
    withTx(async (client) => {
      const gymId = await addGym(client);
      await client.query("UPDATE gyms SET updated_at = NOW() - INTERVAL '1 day' WHERE id = $1", [
        gymId,
      ]);
      await client.query("UPDATE gyms SET status = 'maintenance' WHERE id = $1", [gymId]);
      const { rows } = await client.query(
        'SELECT updated_at = NOW() AS fresh FROM gyms WHERE id = $1',
        [gymId],
      );
      expect(rows[0].fresh).toBe(true);
    }));
});

describe('migrations', () => {
  test('every migration file is recorded and safe to re-apply', () =>
    withTx(async (client) => {
      const files = fs
        .readdirSync(MIGRATIONS)
        .filter((f) => f.endsWith('.sql'))
        .sort();
      const { rows } = await client.query('SELECT name FROM schema_migrations ORDER BY name');
      expect(rows.map((r) => r.name)).toEqual(files);
      for (const file of files) {
        const sql = fs.readFileSync(path.join(MIGRATIONS, file), 'utf8');
        if (!sql.startsWith('-- migrate:no-transaction')) await client.query(sql);
      }
    }));
});
