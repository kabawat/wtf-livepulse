const { refreshHourlyStats } = require('../services/statsService');
const { logger } = require('../lib/logger');

function startStatsRefresher(db, { intervalMs = 15 * 60 * 1000 } = {}) {
  let running = false;

  async function runOnce() {
    if (running) return;
    running = true;
    try {
      await refreshHourlyStats(db);
      logger.info('gym_hourly_stats refreshed');
    } catch (err) {
      logger.error({ err }, 'stats refresh failed');
    } finally {
      running = false;
    }
  }

  runOnce();
  const timer = setInterval(runOnce, intervalMs);
  timer.unref();

  return {
    runOnce,
    stop: () => clearInterval(timer),
  };
}

module.exports = { startStatsRefresher };
