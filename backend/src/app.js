const http = require('http');
const express = require('express');
const { loadConfig } = require('./config');
const { logger, httpLog } = require('./lib/logger');
const { HttpError, notFound, errorHandler } = require('./lib/errors');
const { createGymsRouter } = require('./routes/gyms');
const { createAnalyticsRouter } = require('./routes/analytics');
const { createAnomaliesRouter } = require('./routes/anomalies');
const { createSimulatorRouter } = require('./routes/simulator');
const { createEventsRouter } = require('./routes/events');
const { createSimulatorService } = require('./services/simulatorService');

function createApp({ db, simulator, broadcast = () => {} }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(httpLog);
  app.use(express.json({ limit: '10kb' }));

  const sim = simulator || createSimulatorService({ db, broadcast });

  app.get('/health', async (req, res, next) => {
    try {
      await db.query('SELECT 1');
      res.json({ status: 'ok' });
    } catch (err) {
      logger.warn({ err: err.message }, 'health check failed');
      next(new HttpError(503, 'UNAVAILABLE', 'Database unavailable'));
    }
  });

  app.use('/api/gyms', createGymsRouter(db));
  app.use('/api/analytics', createAnalyticsRouter(db));
  app.use('/api/anomalies', createAnomaliesRouter(db));
  app.use('/api/simulator', createSimulatorRouter(sim));
  app.use('/api/events', createEventsRouter(db));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

async function start() {
  const { PORT, DATABASE_URL } = loadConfig();
  const { pool, waitForDb } = require('./db/pool');
  const { migrate } = require('./db/migrate');
  const { seedCheck } = require('./db/seeds/seed');
  const { createWsServer } = require('./websocket/server');
  const { createAnomalyListener } = require('./db/listener');
  const { startAnomalyDetector } = require('./jobs/anomalyDetector');
  const { startSimulatorJob } = require('./jobs/simulator');
  const { startStatsRefresher } = require('./jobs/statsRefresher');

  await waitForDb();
  await migrate(pool);
  await seedCheck(pool);

  const server = http.createServer();
  const ws = createWsServer(server);
  const simulator = createSimulatorService({ db: pool, broadcast: ws.broadcast });
  const app = createApp({ db: pool, simulator, broadcast: ws.broadcast });
  server.on('request', app);

  const listener = createAnomalyListener({
    connectionString: DATABASE_URL,
    db: pool,
    broadcast: ws.broadcast,
  });
  await listener.connect();

  const detectorJob = startAnomalyDetector(pool);
  const simulatorJob = startSimulatorJob(simulator);
  const refresherJob = startStatsRefresher(pool);

  server.listen(PORT, () => logger.info({ port: PORT }, 'backend listening'));

  let stopping = false;
  const stop = async (signal) => {
    if (stopping) return;
    stopping = true;
    logger.info({ signal }, 'shutting down');
    const forceExit = setTimeout(() => process.exit(1), 10000).unref();
    detectorJob.stop();
    simulatorJob.stop();
    refresherJob.stop();
    await listener.close();
    await ws.close();
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
    clearTimeout(forceExit);
    process.exit(0);
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}

if (require.main === module) {
  start().catch((err) => {
    logger.fatal({ err }, 'startup failed');
    process.exit(1);
  });
}

module.exports = { createApp, start };
