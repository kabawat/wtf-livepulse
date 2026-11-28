const { hourMultiplier, dowMultiplier, planTick } = require('../../src/services/simulatorService');

function seededRng(seed = 42) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

describe('simulatorService pure logic', () => {
  test('hourMultiplier matches DS 4.1 time blocks', () => {
    expect(hourMultiplier(2, 0)).toBe(0);
    expect(hourMultiplier(6, 0)).toBe(0.6);
    expect(hourMultiplier(8, 0)).toBe(1.0);
    expect(hourMultiplier(11, 0)).toBe(0.4);
    expect(hourMultiplier(13, 0)).toBe(0.3);
    expect(hourMultiplier(15, 0)).toBe(0.2);
    expect(hourMultiplier(18, 30)).toBe(0.9);
    expect(hourMultiplier(21, 30)).toBe(0.35);
    expect(hourMultiplier(23, 0)).toBe(0);
  });

  test('dowMultiplier matches DS 4.2 weekday weights', () => {
    expect(dowMultiplier(1)).toBe(1.0);
    expect(dowMultiplier(6)).toBe(0.7);
    expect(dowMultiplier(0)).toBe(0.45);
    expect(dowMultiplier(1)).toBeGreaterThan(dowMultiplier(6));
    expect(dowMultiplier(6)).toBeGreaterThan(dowMultiplier(0));
  });

  test('planTick excludes closed gyms during open hours and scales with speed', () => {
    const gyms = [
      { id: 'g1', status: 'active', opens_at: '06:00:00', closes_at: '22:00:00' },
      { id: 'g2', status: 'active', opens_at: '09:00:00', closes_at: '21:00:00' },
      { id: 'g3', status: 'maintenance', opens_at: '06:00:00', closes_at: '22:00:00' },
    ];
    // 07:30 IST = 02:00 UTC
    const morning = new Date('2026-11-30T02:00:00Z');
    const p1 = planTick({ gyms, now: morning, speed: 1, rng: seededRng(1) });
    expect(p1.poolGyms.map((g) => g.id)).toEqual(['g1']);

    // Peak 08:00 IST vs midday 15:00 IST vs overnight 02:00 IST over 200 samples
    const sampleAvg = (utcIso, speed = 1) => {
      const rng = seededRng(7);
      const dt = new Date(utcIso);
      let sum = 0;
      for (let i = 0; i < 200; i += 1) {
        sum += planTick({ gyms, now: dt, speed, rng }).checkinCount;
      }
      return sum / 200;
    };

    const peakAvg = sampleAvg('2026-11-30T02:30:00Z', 1); // 08:00 IST Mon
    const middayAvg = sampleAvg('2026-11-30T09:30:00Z', 1); // 15:00 IST Mon
    const nightAvg = sampleAvg('2026-11-29T20:30:00Z', 1); // 02:00 IST Mon
    const speed5Avg = sampleAvg('2026-11-30T02:30:00Z', 5);

    expect(peakAvg).toBeGreaterThan(middayAvg);
    expect(middayAvg).toBeGreaterThan(nightAvg);
    expect(speed5Avg).toBeGreaterThan(peakAvg * 3);
  });
});
