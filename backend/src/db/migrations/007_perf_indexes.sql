CREATE INDEX IF NOT EXISTS idx_checkins_gym_checked_out
  ON checkins (gym_id, checked_out DESC)
  WHERE checked_out IS NOT NULL;
