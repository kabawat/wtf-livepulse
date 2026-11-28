const http = require('http');

function loadStart({ migrate }) {
  let start;
  jest.isolateModules(() => {
    jest.doMock('../../src/db/pool', () => ({
      pool: { end: jest.fn() },
      waitForDb: jest.fn().mockResolvedValue(),
    }));
    jest.doMock('../../src/db/migrate', () => ({ migrate }));
    jest.doMock('../../src/db/seeds/seed', () => ({
      seedCheck: jest.fn().mockResolvedValue({ seeded: false, results: [] }),
    }));
    ({ start } = require('../../src/app'));
  });
  return start;
}

describe('startup readiness', () => {
  beforeEach(() => {
    process.env.DATABASE_URL = 'postgres://localhost:5432/db';
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.resetModules();
  });

  test('a failing migration aborts startup before the server listens', async () => {
    const createServer = jest.spyOn(http, 'createServer');
    const start = loadStart({ migrate: jest.fn().mockRejectedValue(new Error('boom')) });
    await expect(start()).rejects.toThrow('boom');
    expect(createServer).not.toHaveBeenCalled();
  });
});
