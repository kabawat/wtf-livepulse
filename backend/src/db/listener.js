const { Client } = require('pg');
const { APP_TZ } = require('../lib/time');
const { logger } = require('../lib/logger');

function createAnomalyListener({ connectionString, db, broadcast, reconnectMs = 2000 }) {
  let client = null;
  let closed = false;
  let timer = null;

  async function handleNotification(msg) {
    if (msg.channel !== 'anomaly' || !msg.payload) return;
    try {
      const { id, event } = JSON.parse(msg.payload);
      const { rows } = await db.query(
        `
        SELECT
          a.id,
          a.gym_id,
          g.name AS gym_name,
          a.type,
          a.severity,
          a.message,
          a.detected_at,
          a.resolved_at
        FROM anomalies a
        JOIN gyms g ON g.id = a.gym_id
        WHERE a.id = $1
        `,
        [id],
      );
      if (rows.length === 0) return;
      const row = rows[0];
      if (event === 'detected') {
        broadcast({
          type: 'ANOMALY_DETECTED',
          anomaly_id: row.id,
          gym_id: row.gym_id,
          gym_name: row.gym_name,
          anomaly_type: row.type,
          severity: row.severity,
          message: row.message,
          detected_at: row.detected_at,
        });
      } else if (event === 'resolved') {
        broadcast({
          type: 'ANOMALY_RESOLVED',
          anomaly_id: row.id,
          gym_id: row.gym_id,
          resolved_at: row.resolved_at,
        });
      }
    } catch (err) {
      logger.warn({ err: err.message }, 'anomaly notification handling failed');
    }
  }

  function scheduleReconnect() {
    if (closed || timer) return;
    timer = setTimeout(() => {
      timer = null;
      connect().catch((err) =>
        logger.warn({ err: err.message }, 'anomaly listener reconnect failed'),
      );
    }, reconnectMs);
    timer.unref();
  }

  async function connect() {
    if (closed) return;
    const c = new Client({ connectionString, options: `-c timezone=${APP_TZ}` });
    client = c;
    c.on('notification', handleNotification);
    c.on('error', (err) => {
      logger.warn({ err: err.message }, 'anomaly listener client error');
      scheduleReconnect();
    });
    c.on('end', () => {
      if (!closed) scheduleReconnect();
    });
    await c.connect();
    await c.query('LISTEN anomaly');
    logger.info('anomaly listener connected');
  }

  async function close() {
    closed = true;
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (client) {
      await client.end().catch(() => {});
      client = null;
    }
  }

  return { connect, close, handleNotification };
}

module.exports = { createAnomalyListener };
