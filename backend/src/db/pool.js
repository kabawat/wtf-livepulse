const { Pool } = require('pg');
const { loadConfig } = require('../config');
const { APP_TZ } = require('../lib/time');
const { logger } = require('../lib/logger');

// Class 42 notices ("already exists, skipping") are expected when repeat-safe migrations re-run.
function logNotice(notice) {
  if (!notice.code?.startsWith('42')) logger.info({ db: notice.message }, 'db notice');
}

function createPool(connectionString, max = 10) {
  const pool = new Pool({ connectionString, max, options: `-c timezone=${APP_TZ}` });
  pool.on('error', (err) => logger.error({ err }, 'idle database client error'));
  pool.on('connect', (client) => client.on('notice', logNotice));
  return pool;
}

const pool = createPool(loadConfig().DATABASE_URL);

async function waitForDb({ retries = 30, delayMs = 2000 } = {}) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await pool.query('SELECT 1');
      return;
    } catch (err) {
      if (attempt >= retries) throw err;
      logger.warn({ attempt, err: err.message }, 'database not ready, retrying');
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

module.exports = { pool, createPool, waitForDb };
