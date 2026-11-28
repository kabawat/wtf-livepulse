jest.mock('../../src/services/anomalyService', () => ({
  runDetectionCycle: jest.fn(),
}));
jest.mock('../../src/services/statsService', () => ({
  refreshHourlyStats: jest.fn(),
}));

const { runDetectionCycle } = require('../../src/services/anomalyService');
const { refreshHourlyStats } = require('../../src/services/statsService');
const { startAnomalyDetector } = require('../../src/jobs/anomalyDetector');
const { startSimulatorJob } = require('../../src/jobs/simulator');
const { startStatsRefresher } = require('../../src/jobs/statsRefresher');

describe('background jobs', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('anomalyDetector runs immediately, skips overlapping cycles, and handles errors', async () => {
    let resolvePending;
    runDetectionCycle.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolvePending = resolve;
        }),
    );

    const job = startAnomalyDetector({}, { intervalMs: 1000 });
    expect(runDetectionCycle).toHaveBeenCalledTimes(1);

    // Overlapping tick should be skipped
    await job.runOnce();
    expect(runDetectionCycle).toHaveBeenCalledTimes(1);

    resolvePending({ created: 1, resolved: 0 });
    await Promise.resolve();
    await Promise.resolve();

    runDetectionCycle.mockRejectedValueOnce(new Error('db fail'));
    await job.runOnce();
    expect(runDetectionCycle).toHaveBeenCalledTimes(2);
    job.stop();
  });

  test('simulator job ticks on interval and catches errors', async () => {
    const sim = { tick: jest.fn().mockRejectedValueOnce(new Error('tick fail')) };
    const job = startSimulatorJob(sim, { intervalMs: 500 });
    jest.advanceTimersByTime(500);
    await Promise.resolve();
    expect(sim.tick).toHaveBeenCalledTimes(1);
    job.stop();
  });

  test('statsRefresher runs on startup and handles errors', async () => {
    refreshHourlyStats.mockResolvedValueOnce();
    const job = startStatsRefresher({}, { intervalMs: 1000 });
    expect(refreshHourlyStats).toHaveBeenCalledTimes(1);
    await Promise.resolve();

    refreshHourlyStats.mockRejectedValueOnce(new Error('refresh fail'));
    await job.runOnce();
    expect(refreshHourlyStats).toHaveBeenCalledTimes(2);
    job.stop();
  });
});
