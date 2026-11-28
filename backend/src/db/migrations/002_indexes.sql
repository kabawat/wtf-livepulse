-- Indexes for the six benchmark queries (TA §8) plus two integrity guards.

-- Q3 churn risk: partial, only active members are indexed.
CREATE INDEX IF NOT EXISTS idx_members_churn_risk
  ON members (last_checkin_at)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_members_gym_id ON members (gym_id);

-- Time-window scans on an append-only, time-ordered table: tiny and cheap to maintain.
CREATE INDEX IF NOT EXISTS idx_checkins_time_brin ON checkins USING BRIN (checked_in);

-- Q1 live occupancy: holds only open sessions (a few hundred rows), enabling an index-only count.
CREATE INDEX IF NOT EXISTS idx_checkins_live_occupancy
  ON checkins (gym_id, checked_out)
  WHERE checked_out IS NULL;

CREATE INDEX IF NOT EXISTS idx_checkins_member ON checkins (member_id, checked_in DESC);

-- Per-gym recent check-in/out feed for /api/gyms/:id/live (< 5 ms total).
CREATE INDEX IF NOT EXISTS idx_checkins_gym_checked_in ON checkins (gym_id, checked_in DESC);

-- Q2 today's revenue and per-gym revenue windows: equality on gym, range on time.
-- INCLUDE (amount) lets revenue sums run index-only, so the planner keeps this index for Q2.
CREATE INDEX IF NOT EXISTS idx_payments_gym_date
  ON payments (gym_id, paid_at DESC) INCLUDE (amount);

-- Q5 cross-gym revenue: INCLUDE makes it covering, so the aggregate is an index-only scan.
CREATE INDEX IF NOT EXISTS idx_payments_date
  ON payments (paid_at DESC) INCLUDE (gym_id, amount);

-- Integrity: a member can have at most one open session.
CREATE UNIQUE INDEX IF NOT EXISTS uq_checkins_open_member
  ON checkins (member_id)
  WHERE checked_out IS NULL;

-- Integrity: at most one unresolved anomaly per gym and type (detector uses ON CONFLICT DO NOTHING).
-- Created before idx_anomalies_active: both cover the same rows, and on a cost tie the planner
-- prefers the most recently created index, so Q6 keeps using the prescribed one.
CREATE UNIQUE INDEX IF NOT EXISTS uq_anomalies_open
  ON anomalies (gym_id, type)
  WHERE resolved = FALSE;

-- Q6 active anomalies: partial, the index holds unresolved rows only.
CREATE INDEX IF NOT EXISTS idx_anomalies_active
  ON anomalies (gym_id, detected_at DESC)
  WHERE resolved = FALSE;
