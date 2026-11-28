const request = require('supertest');
const { createApp } = require('../../src/app');

const db = (query) => ({ query });

describe('app shell', () => {
  test('GET /health returns ok when the database responds', async () => {
    const res = await request(createApp({ db: db(async () => ({ rows: [] })) })).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  test('GET /health returns 503 when the database is down', async () => {
    const down = db(async () => {
      throw new Error('connection refused');
    });
    const res = await request(createApp({ db: down })).get('/health');
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('UNAVAILABLE');
  });

  test('unknown routes return a JSON 404', async () => {
    const res = await request(createApp({ db: db(async () => ({})) })).get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  test('malformed JSON returns 400', async () => {
    const res = await request(createApp({ db: db(async () => ({})) }))
      .post('/api/anything')
      .set('Content-Type', 'application/json')
      .send('{bad');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('BAD_REQUEST');
  });

  test('does not expose x-powered-by', async () => {
    const res = await request(createApp({ db: db(async () => ({})) })).get('/health');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});
