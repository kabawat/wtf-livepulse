-- Core schema (TA §5.1). Every statement is repeat-safe.
-- Extensions beyond the TA DDL are the named constraints (uq_*, ck_*).

CREATE TABLE IF NOT EXISTS schema_migrations (
  name       TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DO $$
BEGIN
  EXECUTE format('ALTER DATABASE %I SET timezone TO %L', current_database(), 'Asia/Kolkata');
END
$$;

SET timezone TO 'Asia/Kolkata';

CREATE TABLE IF NOT EXISTS gyms (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL,
  city        TEXT NOT NULL,
  address     TEXT,
  capacity    INTEGER NOT NULL CHECK (capacity > 0),
  status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'maintenance')),
  opens_at    TIME NOT NULL DEFAULT '06:00',
  closes_at   TIME NOT NULL DEFAULT '22:00',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_gyms_name UNIQUE (name),
  CONSTRAINT ck_gyms_hours CHECK (opens_at < closes_at)
);

CREATE TABLE IF NOT EXISTS members (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id           UUID NOT NULL REFERENCES gyms(id) ON DELETE RESTRICT,
  name             TEXT NOT NULL,
  email            TEXT,
  phone            TEXT,
  plan_type        TEXT NOT NULL CHECK (plan_type IN ('monthly', 'quarterly', 'annual')),
  member_type      TEXT NOT NULL DEFAULT 'new' CHECK (member_type IN ('new', 'renewal')),
  status           TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'frozen')),
  joined_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  plan_expires_at  TIMESTAMPTZ NOT NULL,
  last_checkin_at  TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_members_email UNIQUE (email)
);

CREATE TABLE IF NOT EXISTS checkins (
  id           BIGSERIAL PRIMARY KEY,
  member_id    UUID NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  gym_id       UUID NOT NULL REFERENCES gyms(id) ON DELETE CASCADE,
  checked_in   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  checked_out  TIMESTAMPTZ,
  duration_min INTEGER GENERATED ALWAYS AS (
    CASE WHEN checked_out IS NOT NULL
    THEN EXTRACT(EPOCH FROM (checked_out - checked_in))/60
    ELSE NULL END
  ) STORED,
  CONSTRAINT ck_checkins_out_after_in CHECK (checked_out IS NULL OR checked_out >= checked_in)
);

CREATE TABLE IF NOT EXISTS payments (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id    UUID NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  gym_id       UUID NOT NULL REFERENCES gyms(id) ON DELETE CASCADE,
  amount       NUMERIC(10, 2) NOT NULL CHECK (amount > 0),
  plan_type    TEXT NOT NULL,
  payment_type TEXT NOT NULL DEFAULT 'new' CHECK (payment_type IN ('new', 'renewal')),
  paid_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  notes        TEXT,
  CONSTRAINT ck_payments_plan_type CHECK (plan_type IN ('monthly', 'quarterly', 'annual'))
);

CREATE TABLE IF NOT EXISTS anomalies (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id       UUID NOT NULL REFERENCES gyms(id) ON DELETE CASCADE,
  type         TEXT NOT NULL CHECK (type IN ('zero_checkins', 'capacity_breach', 'revenue_drop')),
  severity     TEXT NOT NULL CHECK (severity IN ('warning', 'critical')),
  message      TEXT NOT NULL,
  resolved     BOOLEAN NOT NULL DEFAULT FALSE,
  dismissed    BOOLEAN NOT NULL DEFAULT FALSE,
  detected_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at  TIMESTAMPTZ,
  CONSTRAINT ck_anomalies_resolution CHECK (resolved = (resolved_at IS NOT NULL)),
  CONSTRAINT ck_anomalies_dismiss_warning CHECK (NOT dismissed OR severity = 'warning')
);
