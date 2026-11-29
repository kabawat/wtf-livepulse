const { execFileSync } = require('child_process');
const path = require('path');
const { Client } = require('pg');

const ROOT = path.resolve(__dirname, '../../..');
const TEST_DB = process.env.TEST_DB_NAME || 'wtf_livepulse_test';

function compose(...args) {
  return execFileSync('docker', ['compose', ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  });
}

function adminUrl() {
  const override = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
  if (override) return new URL(override);
  compose('up', '-d', '--wait', 'db');
  const env = JSON.parse(compose('config', '--format', 'json')).services.db.environment;
  const port = compose('port', 'db', '5432').trim().split(':').pop();
  const url = new URL(`postgres://127.0.0.1:${port}`);
  url.username = env.POSTGRES_USER;
  url.password = env.POSTGRES_PASSWORD;
  url.pathname = `/${env.POSTGRES_DB}`;
  return url;
}

module.exports = async () => {
  const url = adminUrl();
  const admin = new Client({ connectionString: url.toString() });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${TEST_DB} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${TEST_DB}`);
  await admin.end();

  url.pathname = `/${TEST_DB}`;
  process.env.DATABASE_URL = url.toString();
  process.env.LOG_LEVEL = process.env.LOG_LEVEL || 'silent';

  const { createPool } = require('../../src/db/pool');
  const { migrate } = require('../../src/db/migrate');
  const { seedCheck } = require('../../src/db/seeds/seed');
  const pool = createPool(process.env.DATABASE_URL, 2);
  try {
    await migrate(pool);
    await seedCheck(pool);
  } finally {
    await pool.end();
  }
};
