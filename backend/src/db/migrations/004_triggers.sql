-- Anomaly change notifications (delivered on commit) feed the WebSocket broadcaster,
-- so anomalies written by any client reach the UI. gyms.updated_at is maintained on update.

CREATE OR REPLACE FUNCTION notify_anomaly() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_notify(
    'anomaly',
    json_build_object(
      'id', NEW.id,
      'event', CASE WHEN TG_OP = 'INSERT' THEN 'detected' ELSE 'resolved' END
    )::text
  );
  RETURN NULL;
END
$$;

CREATE OR REPLACE TRIGGER anomalies_notify_detected
  AFTER INSERT ON anomalies
  FOR EACH ROW EXECUTE FUNCTION notify_anomaly();

CREATE OR REPLACE TRIGGER anomalies_notify_resolved
  AFTER UPDATE OF resolved ON anomalies
  FOR EACH ROW WHEN (NOT OLD.resolved AND NEW.resolved)
  EXECUTE FUNCTION notify_anomaly();

CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END
$$;

CREATE OR REPLACE TRIGGER gyms_set_updated_at
  BEFORE UPDATE ON gyms
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
