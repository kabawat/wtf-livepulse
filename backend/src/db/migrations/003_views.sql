-- Peak-hours heatmap (TA §5.1.6). Created WITH DATA so it is populated (empty) from the start,
-- which keeps REFRESH ... CONCURRENTLY valid. DOW/HOUR follow the database time zone (Asia/Kolkata).

CREATE MATERIALIZED VIEW IF NOT EXISTS gym_hourly_stats AS
  SELECT
    gym_id,
    EXTRACT(DOW FROM checked_in)::INTEGER  AS day_of_week,
    EXTRACT(HOUR FROM checked_in)::INTEGER AS hour_of_day,
    COUNT(*)                               AS checkin_count
  FROM checkins
  WHERE checked_in >= NOW() - INTERVAL '7 days'
  GROUP BY gym_id, day_of_week, hour_of_day
WITH DATA;

CREATE UNIQUE INDEX IF NOT EXISTS idx_gym_hourly_stats_key
  ON gym_hourly_stats (gym_id, day_of_week, hour_of_day);

-- Concurrent when populated (readers never block), plain otherwise.
CREATE OR REPLACE FUNCTION refresh_gym_hourly_stats() RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  IF (SELECT relispopulated FROM pg_class WHERE oid = 'gym_hourly_stats'::regclass) THEN
    REFRESH MATERIALIZED VIEW CONCURRENTLY gym_hourly_stats;
  ELSE
    REFRESH MATERIALIZED VIEW gym_hourly_stats;
  END IF;
END
$$;
