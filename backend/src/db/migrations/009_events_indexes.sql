CREATE INDEX IF NOT EXISTS idx_checkins_checked_in_desc
  ON checkins (checked_in DESC);

CREATE INDEX IF NOT EXISTS idx_checkins_checked_out_desc
  ON checkins (checked_out DESC)
  WHERE checked_out IS NOT NULL;
