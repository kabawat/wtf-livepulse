const { HttpError, errorHandler } = require('../../src/lib/errors');

function respond(err) {
  const res = {
    status(code) {
      this.code = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  errorHandler(err, {}, res, () => {});
  return res;
}

describe('errorHandler', () => {
  test('maps HttpError with details', () => {
    const res = respond(new HttpError(403, 'FORBIDDEN', 'No', [{ path: 'x' }]));
    expect(res.code).toBe(403);
    expect(res.body).toEqual({
      error: { code: 'FORBIDDEN', message: 'No', details: [{ path: 'x' }] },
    });
  });

  test('hides unexpected errors behind a generic 500', () => {
    const res = respond(new Error('secret stack detail'));
    expect(res.code).toBe(500);
    expect(res.body).toEqual({ error: { code: 'INTERNAL', message: 'Internal server error' } });
  });
});
