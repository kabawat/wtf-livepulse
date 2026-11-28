const { logger } = require('../lib/logger');

function startSimulatorJob(simulator, { intervalMs = 2000 } = {}) {
  const timer = setInterval(() => {
    simulator.tick().catch((err) => {
      logger.error({ err }, 'simulator tick failed');
    });
  }, intervalMs);
  timer.unref();

  return {
    stop: () => clearInterval(timer),
  };
}

module.exports = { startSimulatorJob };
