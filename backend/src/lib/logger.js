const pino = require('pino');

const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  redact: ['req.headers.authorization', 'req.headers.cookie'],
});

function httpLog(req, res, next) {
  const start = process.hrtime.bigint();
  res.on('finish', () => {
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    const level = req.path === '/health' ? 'debug' : res.statusCode >= 500 ? 'error' : 'info';
    logger[level](
      { method: req.method, url: req.originalUrl, status: res.statusCode, ms },
      'request',
    );
  });
  next();
}

module.exports = { logger, httpLog };
