const { logger } = require('./logger');

class HttpError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function notFound(req, res, next) {
  next(new HttpError(404, 'NOT_FOUND', `Route ${req.method} ${req.path} not found`));
}

function errorHandler(err, req, res, next) {
  if (err.type === 'entity.parse.failed') {
    err = new HttpError(400, 'BAD_REQUEST', 'Malformed JSON body');
  }
  if (err instanceof HttpError) {
    const error = { code: err.code, message: err.message };
    if (err.details) error.details = err.details;
    return res.status(err.status).json({ error });
  }
  logger.error({ err }, 'unhandled error');
  return res.status(500).json({ error: { code: 'INTERNAL', message: 'Internal server error' } });
}

module.exports = { HttpError, notFound, errorHandler };
