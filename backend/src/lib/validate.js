const { HttpError } = require('./errors');

function validate(schemas) {
  return (req, res, next) => {
    const input = {};
    for (const [key, schema] of Object.entries(schemas)) {
      const result = schema.safeParse(req[key] ?? {});
      if (!result.success) {
        const details = result.error.issues.map((i) => ({
          path: [key, ...i.path].join('.'),
          message: i.message,
        }));
        return next(new HttpError(400, 'BAD_REQUEST', `Invalid ${key}`, details));
      }
      input[key] = result.data;
    }
    req.input = input;
    return next();
  };
}

module.exports = { validate };
