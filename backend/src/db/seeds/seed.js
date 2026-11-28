const { logger } = require('../../lib/logger');
const { VALIDATIONS } = require('../specQueries');

const VALIDATION_SQL = `SELECT ${VALIDATIONS.map((v) => `(${v.sql}) AS "${v.id}"`).join(', ')}`;

async function validateSeed(pool) {
  const { rows } = await pool.query(VALIDATION_SQL);
  return VALIDATIONS.map(({ id, min, max }) => {
    const value = Number(rows[0][id] ?? 0);
    return { id, value, pass: value >= min && value <= max };
  });
}

async function seedCheck(pool) {
  const { rows } = await pool.query("SELECT to_regproc('seed_livepulse') IS NOT NULL AS installed");
  if (!rows[0].installed) {
    logger.warn('seed_livepulse() is not installed, skipping seed check');
    return { seeded: false, results: [] };
  }
  const start = Date.now();
  const { rows: existing } = await pool.query('SELECT EXISTS (SELECT 1 FROM gyms) AS has_data');
  let seeded = false;
  if (!existing[0].has_data) {
    const { rows: seed } = await pool.query('SELECT seed_livepulse() AS seeded');
    seeded = seed[0].seeded;
  }
  const results = await validateSeed(pool);
  const failed = results.filter((r) => !r.pass).map((r) => r.id);
  const summary = Object.fromEntries(results.map((r) => [r.id, r.value]));
  logger.info({ seeded, ms: Date.now() - start, validation: summary }, 'seed check complete');
  if (failed.length) {
    logger.warn(
      { failed },
      'seed validation outside spec ranges (expected to drift once the simulator runs)',
    );
  }
  return { seeded, results };
}

module.exports = { seedCheck, validateSeed };
