-- The working set (≈300k rows) is cached in memory/SSD, so random reads cost about the same as sequential ones.
-- With the default random_page_cost = 4 (spinning disks), a long simulator run that fills the last 30 days with
-- payments flips the cross-gym aggregate (Q5) to a Seq Scan on payments; 1.1 keeps it on idx_payments_date.
DO $$
BEGIN
  EXECUTE format('ALTER DATABASE %I SET random_page_cost = 1.1', current_database());
END
$$;
