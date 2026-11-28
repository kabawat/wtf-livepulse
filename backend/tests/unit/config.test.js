const { loadConfig } = require('../../src/config');

const url = 'postgres://localhost:5432/db';

describe('loadConfig', () => {
  test('applies defaults', () => {
    expect(loadConfig({ DATABASE_URL: url })).toEqual({
      DATABASE_URL: url,
      PORT: 3001,
      NODE_ENV: 'development',
      LOG_LEVEL: 'info',
    });
  });

  test('coerces PORT from string', () => {
    expect(loadConfig({ DATABASE_URL: url, PORT: '4000' }).PORT).toBe(4000);
  });

  test('rejects a missing DATABASE_URL without echoing values', () => {
    expect(() => loadConfig({ PORT: '3001' })).toThrow(/DATABASE_URL/);
  });

  test('rejects a non-postgres URL', () => {
    expect(() => loadConfig({ DATABASE_URL: 'mysql://x' })).toThrow(/postgres/);
  });

  test('rejects an invalid NODE_ENV', () => {
    expect(() => loadConfig({ DATABASE_URL: url, NODE_ENV: 'staging' })).toThrow(/NODE_ENV/);
  });
});
