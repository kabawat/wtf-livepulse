const fs = require('fs/promises');
const path = require('path');
const { logger } = require('../lib/logger');

const MIGRATIONS_DIR = path.join(__dirname, 'migrations');
const LOCK_KEY = 74_640_001;
const NO_TX = '-- migrate:no-transaction';

async function applyFile(client, name, sql) {
  const tx = !sql.startsWith(NO_TX);
  if (tx) await client.query('BEGIN');
  try {
    await client.query(sql);
    await client.query(
      'INSERT INTO schema_migrations (name) VALUES ($1) ON CONFLICT (name) DO NOTHING',
      [name],
    );
    if (tx) await client.query('COMMIT');
  } catch (err) {
    if (tx) await client.query('ROLLBACK');
    throw new Error(`Migration ${name} failed: ${err.message}`, { cause: err });
  }
}

async function migrate(pool, dir = MIGRATIONS_DIR) {
  const files = (await fs.readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
  const client = await pool.connect();
  try {
    await client.query('SELECT pg_advisory_lock($1)', [LOCK_KEY]);
    await client.query(
      'CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())',
    );
    const { rows } = await client.query('SELECT name FROM schema_migrations');
    const done = new Set(rows.map((r) => r.name));
    const pending = files.filter((f) => !done.has(f));
    for (const name of pending) {
      await applyFile(client, name, await fs.readFile(path.join(dir, name), 'utf8'));
      logger.info({ migration: name }, 'migration applied');
    }
    logger.info({ applied: pending.length, total: files.length }, 'migrations up to date');
    return pending;
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [LOCK_KEY]).catch(() => {});
    client.release();
  }
}

module.exports = { migrate };
