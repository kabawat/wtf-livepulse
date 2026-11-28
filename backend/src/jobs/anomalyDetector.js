const { runDetectionCycle } = require('../services/anomalyService');
const { logger } = require('../lib/logger');

function startAnomalyDetector(db, { intervalMs = 30000 } = {}) {
  let running = false;

  async function runOnce() {
    if (running) return;
    running = true;
    try {
      const res = await runDetectionCycle(db);
      if (res.created > 0 || res.resolved > 0) {
        logger.info(res, 'anomaly detection cycle completed');
      }
    } catch (err) {
      logger.error({ err }, 'anomaly detection cycle failed');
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

module.exports = { startAnomalyDetector };
