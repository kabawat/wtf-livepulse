const shared = {
  testEnvironment: 'node',
  setupFiles: ['<rootDir>/tests/setup.js'],
};

module.exports = {
  maxWorkers: 1,
  collectCoverageFrom: ['src/**/*.js'],
  // coverage.txt (relative paths) is committed as the required coverage report (TA §9.2).
  coverageReporters: [
    'text',
    ['text', { file: 'coverage.txt' }],
    'text-summary',
    'json-summary',
    'lcov',
  ],
  coverageThreshold: {
    global: {
      lines: 80,
      statements: 80,
    },
  },
  projects: [
    { ...shared, displayName: 'unit', testMatch: ['<rootDir>/tests/unit/**/*.test.js'] },
    {
      ...shared,
      displayName: 'integration',
      testMatch: ['<rootDir>/tests/integration/**/*.test.js'],
      globalSetup: '<rootDir>/tests/helpers/globalSetup.js',
    },
  ],
};
