-- p_now is the seed clock (default: p_now); tests pass fixed instants to cover every time of day.
CREATE OR REPLACE FUNCTION seed_livepulse(p_seed DOUBLE PRECISION DEFAULT 0.42, p_now TIMESTAMPTZ DEFAULT now())
RETURNS BOOLEAN
LANGUAGE plpgsql AS $$
DECLARE
  v_started TIMESTAMPTZ := clock_timestamp();
  v_today   CONSTANT DATE := (p_now AT TIME ZONE 'Asia/Kolkata')::date;
  v_target  CONSTANT INTEGER := 270000;
  v_fixed   BIGINT;
  v_weight  DOUBLE PRECISION;
  v_k       DOUBLE PRECISION;
  v_count   BIGINT;
BEGIN
  PERFORM pg_advisory_xact_lock(74640002);
  IF EXISTS (SELECT 1 FROM gyms) THEN
    RAISE NOTICE 'Seed skipped: database already contains data';
    RETURN FALSE;
  END IF;

  PERFORM set_config('timezone', 'Asia/Kolkata', true);
  PERFORM setseed(p_seed);
  PERFORM set_config('client_min_messages', 'warning', true);
  DROP TABLE IF EXISTS seed_gyms, seed_slots, seed_base, seed_people, seed_days, seed_visits;
  PERFORM set_config('client_min_messages', 'notice', true);

  -- Gyms (DS §2) with per-gym targets: status split (C12), churn tiers, open sessions (C2, C3).
  CREATE TEMP TABLE seed_gyms AS
  SELECT t.*,
         NULL::uuid AS id,
         round(t.members * t.active_pct)::int AS n_active,
         round((t.members - round(t.members * t.active_pct)) * 2 / 3.0)::int AS n_inactive,
         p_now - CASE WHEN t.gym_no = 10 THEN interval '130 minutes' ELSE interval '90 minutes' END AS cutoff
  FROM (VALUES
    (1,  'WTF Gyms — Lajpat Nagar',     'New Delhi', 220, TIME '05:30', TIME '22:30', 650, 325, 195, 130, 0.88, 21, 12,   8),
    (2,  'WTF Gyms — Connaught Place',  'New Delhi', 180, TIME '06:00', TIME '22:00', 550, 220, 220, 110, 0.85, 18, 10,   7),
    (3,  'WTF Gyms — Bandra West',      'Mumbai',    300, TIME '05:00', TIME '23:00', 750, 300, 300, 150, 0.90, 24, 14, 280),
    (4,  'WTF Gyms — Powai',            'Mumbai',    250, TIME '05:30', TIME '22:30', 600, 240, 240, 120, 0.87, 19, 11,  12),
    (5,  'WTF Gyms — Indiranagar',      'Bengaluru', 200, TIME '05:30', TIME '22:00', 550, 220, 220, 110, 0.89, 18, 10,   7),
    (6,  'WTF Gyms — Koramangala',      'Bengaluru', 180, TIME '06:00', TIME '22:00', 500, 200, 200, 100, 0.86, 16,  9,   6),
    (7,  'WTF Gyms — Banjara Hills',    'Hyderabad', 160, TIME '06:00', TIME '22:00', 450, 225, 135,  90, 0.84, 14,  8,   6),
    (8,  'WTF Gyms — Sector 18 Noida',  'Noida',     140, TIME '06:00', TIME '21:30', 400, 240, 100,  60, 0.82, 13,  7,   5),
    (9,  'WTF Gyms — Salt Lake',        'Kolkata',   120, TIME '06:00', TIME '21:00', 300, 180,  90,  30, 0.80, 10,  5,   4),
    (10, 'WTF Gyms — Velachery',        'Chennai',   110, TIME '06:00', TIME '21:00', 250, 150,  75,  25, 0.78,  8,  5,   0)
  ) AS t(gym_no, name, city, capacity, opens_at, closes_at, members, n_monthly, n_quarterly, n_annual,
         active_pct, n_high, n_critical, n_open);

  RAISE NOTICE 'Seeding 10 gyms...';
  INSERT INTO gyms (name, city, address, capacity, status, opens_at, closes_at, created_at, updated_at)
  SELECT name, city, split_part(name, ' — ', 2) || ', ' || city, capacity, 'active', opens_at, closes_at, p_now, p_now
  FROM seed_gyms ORDER BY gym_no
  ON CONFLICT (name) DO NOTHING;
  UPDATE seed_gyms s SET id = g.id FROM gyms g WHERE g.name = s.name;
  RAISE NOTICE 'Seeding 10 gyms... done';

  -- 30-minute slots weighted by the DS §4.1 multipliers, zero outside each gym's hours (C5).
  CREATE TEMP TABLE seed_slots AS
  WITH blocks (lo, hi, mult) AS (
    VALUES (330, 420, 0.60), (420, 600, 1.00), (600, 720, 0.40), (720, 840, 0.30),
           (840, 1020, 0.20), (1020, 1260, 0.90), (1260, 1350, 0.35)
  ), open_slots AS (
    SELECT g.gym_no, x * 30 AS start_min, b.mult
    FROM seed_gyms g
    CROSS JOIN generate_series(0, 47) AS x
    JOIN blocks b ON x * 30 >= b.lo AND x * 30 < b.hi
    WHERE x * 30 >= EXTRACT(EPOCH FROM g.opens_at) / 60
      AND x * 30 + 30 <= EXTRACT(EPOCH FROM g.closes_at) / 60
  )
  SELECT gym_no, start_min,
         (SUM(mult) OVER (PARTITION BY gym_no ORDER BY start_min)
          / SUM(mult) OVER (PARTITION BY gym_no))::float8 AS cum
  FROM open_slots;
  CREATE INDEX ON seed_slots (gym_no, cum);

  -- One row per member with every random draw taken in a single deterministic pass.
  CREATE TEMP TABLE seed_base AS
  WITH buckets AS (
    SELECT g.gym_no, p.plan, p.n, p.dur,
           round(0.2 * p.n)::int AS n_renewal,
           round(0.12 * p.n)::int AS n_cohort,
           CASE WHEN p.plan = 'monthly' THEN 0 ELSE round(0.2 * round(0.12 * p.n))::int END AS n_cohort_renewal,
           floor(random() * 7)::int AS o
    FROM seed_gyms g
    CROSS JOIN LATERAL (VALUES ('monthly', g.n_monthly, 30), ('quarterly', g.n_quarterly, 90),
                               ('annual', g.n_annual, 365)) AS p(plan, n, dur)
  ), ranked AS (
    SELECT b.*, row_number() OVER (PARTITION BY b.gym_no, b.plan ORDER BY random()) AS i
    FROM buckets b, generate_series(1, b.n)
  )
  SELECT row_number() OVER (ORDER BY gym_no, plan, i) AS seq,
         gym_no, plan, dur, i, o,
         i <= n_renewal AS renewal,
         i <= n_cohort_renewal OR (i > n_renewal AND i <= n_renewal + n_cohort - n_cohort_renewal) AS cohort,
         random() AS r_status, random() AS r_tier, random() AS r_first, random() AS r_last,
         random() AS r_ph1, random() AS r_ph2, random() AS r_f, random() AS r_join, random() AS r_pay,
         random() AS r_off, random() AS r_anchor_day, random() AS r_anchor_u, random() AS r_anchor_jit,
         random() AS r_anchor_dur, random() AS r_open, random() AS r_open_at
  FROM ranked;

  -- Members (DS §3): status, churn tier, join date, payments, anchor (forced last check-in) and visit window.
  CREATE TEMP TABLE seed_people AS
  WITH names AS (
    SELECT ARRAY['Aarav','Vivaan','Aditya','Arjun','Rahul','Rohan','Ankit','Karan','Vikram','Siddharth',
                 'Nikhil','Amit','Rajesh','Suresh','Manish','Pranav','Harsh','Kunal','Varun','Yash',
                 'Ishaan','Dhruv','Sahil','Abhishek','Gaurav','Deepak','Naveen','Sandeep','Akash','Tarun',
                 'Priya','Neha','Ananya','Diya','Pooja','Sneha','Kavya','Riya','Aisha','Meera',
                 'Shreya','Isha','Nisha','Anjali','Divya','Simran','Tanvi','Sakshi','Pallavi','Swati',
                 'Aditi','Kriti','Nandini','Radhika','Lakshmi','Shalini','Bhavna','Kirti','Megha','Payal'] AS fn,
           ARRAY['Sharma','Verma','Gupta','Mehta','Patel','Shah','Singh','Kumar','Reddy','Rao',
                 'Nair','Menon','Iyer','Iyengar','Pillai','Das','Banerjee','Chatterjee','Mukherjee','Bose',
                 'Sen','Ghosh','Joshi','Kulkarni','Deshpande','Patil','Jain','Agarwal','Malhotra','Kapoor',
                 'Khanna','Chopra','Bhatia','Saxena','Srivastava','Mishra','Pandey','Tiwari','Chauhan','Yadav',
                 'Naidu','Krishnan','Subramanian','Fernandes','Dsouza'] AS ln
  ), ranked AS (
    SELECT b.*, g.n_active, g.n_inactive, g.n_high, g.n_critical, g.opens_at, g.closes_at,
           row_number() OVER (PARTITION BY b.gym_no ORDER BY NOT b.cohort, b.r_status) AS rk_status,
           row_number() OVER (PARTITION BY b.gym_no, b.plan, b.cohort AND NOT b.renewal ORDER BY b.i) AS rk_new,
           row_number() OVER (PARTITION BY b.gym_no, b.plan, b.cohort ORDER BY b.i) - 1 AS j
    FROM seed_base b JOIN seed_gyms g USING (gym_no)
  ), statused AS (
    SELECT r.*,
           CASE WHEN rk_status <= n_active THEN 'active'
                WHEN rk_status <= n_active + n_inactive THEN 'inactive'
                ELSE 'frozen' END AS status
    FROM ranked r
  ), tiered AS (
    SELECT s.*,
           CASE WHEN s.status = 'active' AND NOT s.cohort AND NOT s.renewal THEN
             row_number() OVER (PARTITION BY s.gym_no, s.status = 'active' AND NOT s.cohort AND NOT s.renewal
                                ORDER BY s.r_tier)
           END AS rk_tier
    FROM statused s
  ), segmented AS (
    SELECT t.*,
           CASE WHEN t.rk_tier <= t.n_high THEN 'high'
                WHEN t.rk_tier <= t.n_high + t.n_critical THEN 'critical' END AS tier,
           CASE WHEN t.gym_no = 9 AND t.cohort AND NOT t.renewal
                     AND ((t.plan = 'monthly' AND t.rk_new <= 6) OR (t.plan = 'quarterly' AND t.rk_new <= 2))
                  THEN 'last_week'
                WHEN t.gym_no = 9 AND t.cohort AND NOT t.renewal AND t.plan = 'monthly' AND t.rk_new = 7
                  THEN 'today' END AS scenario,
           CASE WHEN t.cohort THEN (7 * (t.j % 4) + (t.j / 4 + t.o) % 7)::int END AS d0
    FROM tiered t
  ), dated AS (
    -- C7: a weekly sales calendar for the 30-day cohort. Payment j of a gym's plan lands j % 4 weeks back
    -- on weekday offset (j / 4 + o) % 7, so every same-weekday pair (today, 7 days ago) carries the same
    -- plan mix and today never trails last week. Salt Lake's regular payments skip both days (Scenario C).
    SELECT s.*,
           CASE WHEN s.gym_no = 9 AND s.d0 IN (0, 7) THEN s.d0 + 1 ELSE s.d0 END AS d
    FROM segmented s
  ), slotted AS (
    SELECT s.*,
           ((v_today - s.d) + s.opens_at + s.r_pay * (s.closes_at - s.opens_at))::timestamp
             AT TIME ZONE 'Asia/Kolkata' AS slot
    FROM dated s
  ), instants AS (
    SELECT s.*,
           CASE s.scenario
             WHEN 'last_week' THEN
               greatest(v_today::timestamptz - interval '7 days', p_now - interval '7 days 3 hours')
               + s.r_pay * (p_now - interval '7 days'
                            - greatest(v_today::timestamptz - interval '7 days', p_now - interval '7 days 3 hours'))
             WHEN 'today' THEN
               CASE WHEN p_now - v_today::timestamptz >= interval '10 minutes'
                    THEN v_today::timestamptz + s.r_pay * (p_now - interval '1 minute' - v_today::timestamptz)
                    ELSE p_now - interval '1 day' - s.r_pay * interval '1 hour' END
             -- Today's slots still ahead of the seed clock are booked within the part of today already elapsed.
             ELSE CASE WHEN s.slot >= p_now THEN v_today::timestamptz + s.r_pay * (p_now - v_today::timestamptz)
                       ELSE s.slot END
           END AS pay_instant
    FROM slotted s
  ), joined AS (
    SELECT s.*,
           CASE
             WHEN s.cohort AND s.renewal THEN s.pay_instant - s.dur * interval '1 day' - s.r_off * interval '5 minutes'
             WHEN s.cohort THEN s.pay_instant - s.r_off * interval '5 minutes'
             WHEN s.renewal THEN p_now - (CASE s.plan WHEN 'monthly' THEN 91 + s.r_join * 89
                                                      WHEN 'quarterly' THEN 121.5 + s.r_join * 58.5
                                                      ELSE 396.5 + s.r_join * 58.5 END) * interval '1 day'
             WHEN s.tier = 'high' THEN p_now - (61 + s.r_join * 29) * interval '1 day'
             WHEN s.tier = 'critical' THEN p_now - (65 + s.r_join * 25) * interval '1 day'
             WHEN s.status = 'inactive' THEN p_now - (91 + s.r_join * 89) * interval '1 day'
             ELSE p_now - (31.5 + s.r_join * 58.5) * interval '1 day'
           END AS joined_at
    FROM instants s
  ), paid AS (
    SELECT j.*,
           CASE WHEN j.cohort AND j.renewal THEN j.pay_instant - j.dur * interval '1 day'
                WHEN j.cohort THEN j.pay_instant
                ELSE j.joined_at + j.r_off * interval '5 minutes' END AS first_paid,
           v_today - j.joined_at::date AS jd
    FROM joined j
  ), anchored AS (
    SELECT p.*,
           p.first_paid + CASE WHEN p.renewal THEN p.dur * interval '1 day' END AS second_paid,
           CASE
             WHEN p.tier = 'high' THEN v_today - (46 + floor(p.r_anchor_day * 14))::int
             WHEN p.tier = 'critical' THEN v_today - (62 + floor(p.r_anchor_day * (p.jd - 63)))::int
             WHEN p.status = 'inactive' THEN v_today - (47 + floor(p.r_anchor_day * 42))::int
             WHEN p.status = 'frozen'
               THEN v_today - (16 + floor(p.r_anchor_day * (least(43, p.jd - 2) - 15)))::int
           END AS anchor_day
    FROM paid p
  )
  SELECT gen_random_uuid() AS id,
         a.seq, a.gym_no, a.plan, a.dur, a.renewal, a.cohort, a.status, a.tier, a.scenario,
         n.fn[1 + floor(a.r_first * array_length(n.fn, 1))::int] || ' '
           || n.ln[1 + floor(a.r_last * array_length(n.ln, 1))::int] AS name,
         lower(n.fn[1 + floor(a.r_first * array_length(n.fn, 1))::int]) || '.'
           || lower(n.ln[1 + floor(a.r_last * array_length(n.ln, 1))::int]) || a.seq || '@gmail.com' AS email,
         (ARRAY['9', '8', '7'])[1 + floor(a.r_ph1 * 3)::int] || lpad(floor(a.r_ph2 * 1e9)::bigint::text, 9, '0') AS phone,
         0.6 + a.r_f * 0.8 AS f,
         a.joined_at, a.first_paid, a.second_paid,
         coalesce(a.second_paid, a.first_paid) + a.dur * interval '1 day' AS plan_expires_at,
         a.anchor_day,
         ((a.anchor_day + make_interval(mins => sl.start_min))::timestamp + a.r_anchor_jit * interval '30 minutes')
           AT TIME ZONE 'Asia/Kolkata' AS anchor,
         (((v_today - 1) + make_interval(mins => sl.start_min))::timestamp + a.r_anchor_jit * interval '30 minutes')
           AT TIME ZONE 'Asia/Kolkata' AS fallback,
         45 + a.r_anchor_dur * 45 AS anchor_minutes,
         greatest(a.joined_at::date + 1, v_today - 89) AS w_lo,
         coalesce(a.anchor_day - 1, v_today) AS w_hi,
         a.r_open, a.r_open_at
  FROM anchored a
  CROSS JOIN names n
  CROSS JOIN LATERAL (
    SELECT s.start_min FROM seed_slots s
    WHERE s.gym_no = a.gym_no AND s.cum > a.r_anchor_u
    ORDER BY s.cum LIMIT 1
  ) sl
  ORDER BY a.seq;

  RAISE NOTICE 'Seeding 5000 members...';
  INSERT INTO members (id, gym_id, name, email, phone, plan_type, member_type, status, joined_at, plan_expires_at,
                       created_at)
  SELECT p.id, g.id, p.name, p.email, p.phone, p.plan,
         CASE WHEN p.renewal THEN 'renewal' ELSE 'new' END, p.status, p.joined_at, p.plan_expires_at, p_now
  FROM seed_people p JOIN seed_gyms g USING (gym_no)
  ORDER BY p.seq;
  RAISE NOTICE 'Seeding 5000 members... done';

  -- Check-ins (DS §4): one candidate row per member-day, weighted by DOW and a per-member frequency factor.
  CREATE TEMP TABLE seed_days AS
  SELECT p.seq, p.gym_no, d::date AS day,
         p.f * (ARRAY[1.00, 0.95, 0.90, 0.95, 0.85, 0.70, 0.45])[EXTRACT(ISODOW FROM d)::int] AS w,
         random() AS r_round,
         random() AS u1, random() AS u2, random() AS u3, random() AS u4,
         random() AS j1, random() AS j2, random() AS d1, random() AS d2
  FROM seed_people p, generate_series(p.w_lo::timestamp, p.w_hi::timestamp, interval '1 day') AS d
  WHERE p.w_lo <= p.w_hi;

  SELECT count(*) FILTER (WHERE anchor IS NOT NULL) + (SELECT sum(n_open) FROM seed_gyms)
  INTO v_fixed FROM seed_people;
  SELECT sum(w) INTO v_weight FROM seed_days;
  v_k := (v_target - v_fixed) / v_weight;

  RAISE NOTICE 'Seeding 90 days of check-ins...';
  CREATE TEMP TABLE seed_visits (
    seq BIGINT NOT NULL,
    gym_no INTEGER NOT NULL,
    checked_in TIMESTAMPTZ NOT NULL,
    checked_out TIMESTAMPTZ
  );

  -- Up to two sessions per member-day; a second session is redrawn (3 tries) until it is >= 100 min
  -- from the first, so sessions (45-90 min) never overlap.
  INSERT INTO seed_visits
  WITH counts AS (
    SELECT d.*, least(2, floor(v_k * d.w + d.r_round))::int AS v FROM seed_days d
  ), draws AS (
    SELECT c.seq, c.gym_no, c.day, k.n, k.u, k.j, k.dr
    FROM counts c
    CROSS JOIN LATERAL (VALUES (1, c.u1, c.j1, c.d1), (2, c.u2, c.j2, c.d2),
                               (3, c.u3, c.j2, c.d2), (4, c.u4, c.j2, c.d2)) AS k(n, u, j, dr)
    WHERE c.v >= 1 AND (k.n = 1 OR c.v = 2)
  ), timed AS (
    SELECT d.*,
           ((d.day + make_interval(mins => sl.start_min))::timestamp + d.j * interval '30 minutes')
             AT TIME ZONE 'Asia/Kolkata' AS ts
    FROM draws d
    CROSS JOIN LATERAL (
      SELECT s.start_min FROM seed_slots s
      WHERE s.gym_no = d.gym_no AND s.cum > d.u
      ORDER BY s.cum LIMIT 1
    ) sl
  ), firsts AS (
    SELECT * FROM timed WHERE n = 1
  ), seconds AS (
    SELECT DISTINCT ON (t.seq, t.day) t.*
    FROM timed t JOIN firsts f ON f.seq = t.seq AND f.day = t.day
    WHERE t.n > 1 AND abs(EXTRACT(EPOCH FROM t.ts - f.ts)) >= 6000
    ORDER BY t.seq, t.day, t.n
  )
  SELECT v.seq, v.gym_no, v.ts, v.ts + (45 + v.dr * 45) * interval '1 minute'
  FROM (SELECT * FROM firsts UNION ALL SELECT * FROM seconds) v
  JOIN seed_gyms g USING (gym_no)
  WHERE v.ts <= g.cutoff;

  -- Anchors fix last_checkin_at for churn tiers, inactive and frozen members (DS §3.3).
  INSERT INTO seed_visits
  SELECT seq, gym_no, anchor, anchor + anchor_minutes * interval '1 minute'
  FROM seed_people WHERE anchor IS NOT NULL;

  CREATE INDEX ON seed_visits (seq, checked_in);

  -- Healthy members who joined at least two days ago but drew no visit get one yesterday (C31).
  INSERT INTO seed_visits
  SELECT p.seq, p.gym_no, p.fallback, p.fallback + p.anchor_minutes * interval '1 minute'
  FROM seed_people p JOIN seed_gyms g USING (gym_no)
  WHERE p.anchor_day IS NULL AND p.w_lo <= v_today - 1 AND p.fallback <= g.cutoff
    AND NOT EXISTS (SELECT 1 FROM seed_visits v WHERE v.seq = p.seq);

  -- Members currently inside (DS §4.4, §6): distinct healthy members with no session in the last 3 hours.
  INSERT INTO seed_visits
  SELECT c.seq, c.gym_no, p_now - (1 + c.r_open_at * 89) * interval '1 minute', NULL
  FROM (
    SELECT p.seq, p.gym_no, p.r_open_at,
           row_number() OVER (PARTITION BY p.gym_no ORDER BY p.r_open) AS rk
    FROM seed_people p
    WHERE p.status = 'active' AND p.anchor_day IS NULL AND p.joined_at < p_now - interval '1 day'
      AND NOT EXISTS (SELECT 1 FROM seed_visits v
                      WHERE v.seq = p.seq AND v.checked_in > p_now - interval '3 hours')
  ) c
  JOIN seed_gyms g USING (gym_no)
  WHERE c.rk <= g.n_open;

  INSERT INTO checkins (member_id, gym_id, checked_in, checked_out)
  SELECT p.id, g.id, v.checked_in, v.checked_out
  FROM seed_visits v
  JOIN seed_people p USING (seq)
  JOIN seed_gyms g ON g.gym_no = v.gym_no
  ORDER BY v.checked_in;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RAISE NOTICE 'Seeding 90 days of check-ins... done (% rows, k=%)', v_count, round(v_k::numeric, 4);

  -- Payments (DS §5): one per new member, two per renewal member, exact plan prices.
  RAISE NOTICE 'Seeding payments...';
  INSERT INTO payments (member_id, gym_id, amount, plan_type, payment_type, paid_at)
  SELECT p.id, g.id,
         CASE p.plan WHEN 'monthly' THEN 1499 WHEN 'quarterly' THEN 3999 ELSE 11999 END,
         p.plan, x.payment_type, x.paid_at
  FROM seed_people p
  JOIN seed_gyms g USING (gym_no)
  CROSS JOIN LATERAL (VALUES ('new', p.first_paid), ('renewal', p.second_paid)) AS x(payment_type, paid_at)
  WHERE x.paid_at IS NOT NULL
  ORDER BY x.paid_at;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RAISE NOTICE 'Seeding payments... done (% rows)', v_count;

  UPDATE members m SET last_checkin_at = x.last_in
  FROM (SELECT member_id, max(checked_in) AS last_in FROM checkins GROUP BY member_id) x
  WHERE m.id = x.member_id;

  PERFORM refresh_gym_hourly_stats();
  -- Store each gym's heatmap rows together so the Q4 lookup is a cheap index scan, not a tie with a Seq Scan.
  CLUSTER gym_hourly_stats USING idx_gym_hourly_stats_key;
  ANALYZE gyms, members, checkins, payments, anomalies, gym_hourly_stats;
  DROP TABLE seed_gyms, seed_slots, seed_base, seed_people, seed_days, seed_visits;

  RAISE NOTICE 'Seed complete in % ms', round(EXTRACT(EPOCH FROM clock_timestamp() - v_started) * 1000);
  RETURN TRUE;
END
$$;

-- Baseline reset: wipes all business data (keeps schema and migrations) and seeds afresh.
CREATE OR REPLACE FUNCTION reseed_livepulse(p_seed DOUBLE PRECISION DEFAULT 0.42, p_now TIMESTAMPTZ DEFAULT now())
RETURNS BOOLEAN
LANGUAGE plpgsql AS $$
BEGIN
  TRUNCATE anomalies, payments, checkins, members, gyms RESTART IDENTITY;
  RETURN seed_livepulse(p_seed, p_now);
END
$$;

SELECT seed_livepulse();

INSERT INTO schema_migrations (name) VALUES
  ('001_initial.sql'),
  ('002_indexes.sql'),
  ('003_views.sql'),
  ('004_triggers.sql'),
  ('005_seed.sql')
ON CONFLICT (name) DO NOTHING;
