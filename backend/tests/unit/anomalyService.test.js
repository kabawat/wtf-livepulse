const { evaluate } = require('../../src/services/anomalyService');

function baseMetric(overrides = {}) {
  return {
    gym_id: '00000000-0000-4000-8000-000000000001',
    gym_name: 'WTF Gyms — Test',
    status: 'active',
    capacity: 100,
    in_operating_hours: true,
    current_occupancy: 50,
    has_recent_checkin: true,
    latest_checkin_at: '2026-11-28T10:00:00Z',
    today_revenue: 10000,
    baseline_revenue: 10000,
    open_anomalies: {},
    ...overrides,
  };
}

describe('anomalyService.evaluate', () => {
  test('fires zero_checkins when active, in hours, and no recent checkin', () => {
    const { create, resolve } = evaluate([baseMetric({ has_recent_checkin: false })]);
    expect(create).toHaveLength(1);
    expect(create[0]).toMatchObject({ type: 'zero_checkins', severity: 'warning' });
    expect(resolve).toHaveLength(0);
  });

  test('does not fire zero_checkins outside operating hours or when inactive', () => {
    const { create } = evaluate([
      baseMetric({ has_recent_checkin: false, in_operating_hours: false }),
      baseMetric({ has_recent_checkin: false, status: 'maintenance' }),
    ]);
    expect(create).toHaveLength(0);
  });

  test('auto-resolves zero_checkins when a checkin occurs after detected_at', () => {
    const { create, resolve } = evaluate([
      baseMetric({
        has_recent_checkin: true,
        latest_checkin_at: '2026-11-28T10:05:00Z',
        open_anomalies: {
          zero_checkins: { id: 'a1', detected_at: '2026-11-28T10:00:00Z' },
        },
      }),
    ]);
    expect(create).toHaveLength(0);
    expect(resolve).toEqual(['a1']);
  });

  test('fires capacity_breach strictly above 90% and not at exactly 90%', () => {
    const at90 = evaluate([baseMetric({ capacity: 100, current_occupancy: 90 })]);
    expect(at90.create).toHaveLength(0);

    const above90 = evaluate([baseMetric({ capacity: 100, current_occupancy: 91 })]);
    expect(above90.create).toHaveLength(1);
    expect(above90.create[0]).toMatchObject({ type: 'capacity_breach', severity: 'critical' });
  });

  test('holds capacity_breach between 85% and 90% and auto-resolves below 85%', () => {
    const open = { capacity_breach: { id: 'a2', detected_at: '2026-11-28T10:00:00Z' } };
    const held = evaluate([
      baseMetric({ capacity: 100, current_occupancy: 85, open_anomalies: open }),
    ]);
    expect(held.resolve).toHaveLength(0);

    const cleared = evaluate([
      baseMetric({ capacity: 100, current_occupancy: 84, open_anomalies: open }),
    ]);
    expect(cleared.resolve).toEqual(['a2']);
  });

  test('fires revenue_drop when today <= 70% of the same weekday last week, with no extra floor', () => {
    const noBaseline = evaluate([baseMetric({ baseline_revenue: 0, today_revenue: 0 })]);
    expect(noBaseline.create).toHaveLength(0);

    const at71 = evaluate([baseMetric({ baseline_revenue: 10000, today_revenue: 7100 })]);
    expect(at71.create).toHaveLength(0);

    const at70 = evaluate([baseMetric({ baseline_revenue: 10000, today_revenue: 7000 })]);
    expect(at70.create).toHaveLength(1);
    expect(at70.create[0]).toMatchObject({ type: 'revenue_drop', severity: 'warning' });

    const onePayment = evaluate([baseMetric({ baseline_revenue: 1499, today_revenue: 0 })]);
    expect(onePayment.create).toHaveLength(1);
  });

  test('revenue_drop message reports the drop for the Salt Lake scenario numbers', () => {
    const { create } = evaluate([baseMetric({ baseline_revenue: 16992, today_revenue: 1499 })]);
    expect(create[0].message).toBe(
      'Revenue drop of 91% at WTF Gyms — Test (₹1499 vs ₹16992 last week)',
    );
  });

  test('a matching or higher today never fires revenue_drop', () => {
    const { create } = evaluate([
      baseMetric({ baseline_revenue: 11999, today_revenue: 11999 }),
      baseMetric({ baseline_revenue: 2998, today_revenue: 17497 }),
    ]);
    expect(create).toHaveLength(0);
  });

  test('auto-resolves revenue_drop when today recovers to >= 80% of baseline', () => {
    const open = { revenue_drop: { id: 'a3', detected_at: '2026-11-28T10:00:00Z' } };
    const stillLow = evaluate([
      baseMetric({ baseline_revenue: 10000, today_revenue: 7900, open_anomalies: open }),
    ]);
    expect(stillLow.resolve).toHaveLength(0);

    const recovered = evaluate([
      baseMetric({ baseline_revenue: 10000, today_revenue: 8000, open_anomalies: open }),
    ]);
    expect(recovered.resolve).toEqual(['a3']);
  });

  test('auto-resolves revenue_drop when the baseline window is empty (new day)', () => {
    const open = { revenue_drop: { id: 'a4', detected_at: '2026-11-28T10:00:00Z' } };
    const { resolve } = evaluate([
      baseMetric({ baseline_revenue: 0, today_revenue: 0, open_anomalies: open }),
    ]);
    expect(resolve).toEqual(['a4']);
  });
});
