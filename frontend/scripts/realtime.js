/* eslint-disable no-console */
/* global process */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE_URL =
  process.env.E2E_BASE_URL || `http://localhost:${process.env.FRONTEND_PORT || 3000}`;
const OUTPUT_PATH = path.join(ROOT_DIR, 'benchmarks/results/realtime.json');
const TRACKED_PANELS = [
  'summary-bar',
  'occupancy-card',
  'revenue-card',
  'anomaly-badge',
  'activity-feed',
];

const numberFmt = new Intl.NumberFormat('en-IN');
const inrFmt = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function ensureIsolatedEnv() {
  const project = process.env.COMPOSE_PROJECT_NAME;
  if (!project || project === 'wtf-livepulse') {
    throw new Error(
      'Refusing to run against the default stack. Set COMPOSE_PROJECT_NAME to an isolated project (e.g. wtf_rt_bench) with its own ports.',
    );
  }
}

function runSql(query, vars = {}) {
  const varArgs = Object.entries(vars).flatMap(([key, value]) => ['-v', `${key}=${value}`]);
  return execFileSync(
    'docker',
    [
      'compose',
      'exec',
      '-T',
      'db',
      'psql',
      '-U',
      process.env.POSTGRES_USER || 'wtf',
      '-d',
      process.env.POSTGRES_DB || 'wtf_livepulse',
      '-tAq',
      ...varArgs,
    ],
    { cwd: ROOT_DIR, encoding: 'utf8', input: query },
  ).trim();
}

async function apiFetch(urlPath, init) {
  const response = await fetch(`${BASE_URL}${urlPath}`, init);
  if (!response.ok) {
    const bodyText = await response.text().catch(() => '');
    throw new Error(`HTTP ${response.status} on ${urlPath}: ${bodyText.slice(0, 200)}`);
  }
  return response.json();
}

function apiPost(urlPath, body = {}) {
  return apiFetch(urlPath, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function summarize(values) {
  const sorted = values.filter(Number.isFinite).sort((left, right) => left - right);
  if (sorted.length === 0) return { n: 0 };
  const quantile = (fraction) =>
    sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * fraction))];
  const round1 = (value) => Math.round(value * 10) / 10;
  const total = sorted.reduce((acc, value) => acc + value, 0);
  return {
    n: sorted.length,
    avg: round1(total / sorted.length),
    p50: round1(quantile(0.5)),
    p95: round1(quantile(0.95)),
    max: round1(sorted[sorted.length - 1]),
  };
}

// Injected before app scripts to timestamp WS frames and tracked DOM text mutations.
function installProbe(trackedIds) {
  const MAX_BUFFER = 5000;
  window.__rt = { ws: [], dom: [] };
  const nowMs = () => performance.timeOrigin + performance.now();
  const NativeWebSocket = window.WebSocket;

  window.WebSocket = class extends NativeWebSocket {
    constructor(...args) {
      super(...args);
      this.addEventListener('message', (frame) => {
        try {
          const payload = JSON.parse(frame.data);
          window.__rt.ws.push({ timeMs: nowMs(), payload });
          if (window.__rt.ws.length > MAX_BUFFER) window.__rt.ws.shift();
        } catch {
          // Ignore non-JSON frames
        }
      });
    }
  };

  const lastTextById = {};
  const recordChanges = () => {
    const timeMs = nowMs();
    for (const panelId of trackedIds) {
      const element = document.querySelector(`[data-testid="${panelId}"]`);
      const text = element ? element.textContent : null;
      if (text !== lastTextById[panelId]) {
        lastTextById[panelId] = text;
        window.__rt.dom.push({ timeMs, id: panelId, text });
        if (window.__rt.dom.length > MAX_BUFFER) window.__rt.dom.shift();
      }
    }
  };

  document.addEventListener('DOMContentLoaded', () => {
    new MutationObserver(recordChanges).observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
    });
  });
}

async function openClient(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.addInitScript(installProbe, TRACKED_PANELS);
  await page.goto(BASE_URL);
  await page.getByTestId('ws-status').first().waitFor({ timeout: 15_000 });
  await page.waitForFunction(
    () => document.querySelector('[data-testid="ws-status"]')?.dataset.status === 'open',
    null,
    { timeout: 15_000 },
  );
  await page.getByTestId('gym-select').locator('option').nth(9).waitFor({
    state: 'attached',
    timeout: 15_000,
  });
  return page;
}

function readProbeSlice(page, wsFrom = 0, domFrom = 0) {
  return page.evaluate(
    ({ wsStart, domStart }) => ({
      ws: window.__rt.ws.slice(wsStart),
      dom: window.__rt.dom.slice(domStart),
      wsTotal: window.__rt.ws.length,
      domTotal: window.__rt.dom.length,
    }),
    { wsStart: wsFrom, domStart: domFrom },
  );
}

function findDomMatch(domEvents, startIdx, panelId, minTimeMs, predicate = () => true) {
  for (let idx = startIdx; idx < domEvents.length; idx += 1) {
    const entry = domEvents[idx];
    if (entry.timeMs >= minTimeMs && entry.id === panelId && predicate(entry.text)) {
      return { entry, nextIdx: idx };
    }
  }
  return null;
}

async function measureLiveLatency(page, selectedGymId, speed, seconds) {
  const gyms = await apiFetch('/api/gyms');
  const occupancyByGym = new Map(gyms.map((gym) => [gym.id, gym.current_occupancy]));
  const revenueByGym = new Map(gyms.map((gym) => [gym.id, gym.today_revenue]));
  const sumMap = (map) => [...map.values()].reduce((acc, value) => acc + value, 0);

  const baseline = await readProbeSlice(page);
  await apiPost('/api/simulator/start', { speed });
  await sleep(seconds * 1000);
  await apiPost('/api/simulator/stop');
  await sleep(1000);

  const { ws, dom } = await readProbeSlice(page, baseline.wsTotal, baseline.domTotal);
  const events = ws.filter((item) => /^(CHECKIN|CHECKOUT|PAYMENT)_EVENT$/.test(item.payload.type));

  const bursts = [];
  for (const item of events) {
    const currentBurst = bursts.at(-1);
    if (currentBurst && item.timeMs - currentBurst.at(-1).timeMs < 30) {
      currentBurst.push(item);
    } else {
      bursts.push([item]);
    }
  }

  const kindOf = (item) => (item.payload.type === 'PAYMENT_EVENT' ? 'revenue' : 'occupancy');
  const metrics = {
    occupancy: { wsArrival: [], summaryRender: [], cardSettled: [] },
    revenue: { wsArrival: [], summaryRender: [], cardSettled: [] },
  };
  let missingDomUpdates = 0;
  let domCursor = 0;

  for (const burst of bursts) {
    const before = {
      totalOccupancy: sumMap(occupancyByGym),
      totalRevenue: sumMap(revenueByGym),
      gymOccupancy: occupancyByGym.get(selectedGymId),
      gymRevenue: revenueByGym.get(selectedGymId),
    };

    for (const item of burst) {
      const { payload, timeMs } = item;
      if (payload.type === 'PAYMENT_EVENT') {
        revenueByGym.set(payload.gym_id, payload.today_total);
      } else {
        occupancyByGym.set(payload.gym_id, payload.current_occupancy);
      }
      metrics[kindOf(item)].wsArrival.push(timeMs - Date.parse(payload.timestamp));
    }

    const totalOcc = sumMap(occupancyByGym);
    const totalRev = sumMap(revenueByGym);
    const gymOcc = occupancyByGym.get(selectedGymId);
    const gymRev = revenueByGym.get(selectedGymId);
    const burstStartMs = burst[0].timeMs;

    while (domCursor < dom.length && dom[domCursor].timeMs < burstStartMs) {
      domCursor += 1;
    }

    const checks = [
      {
        kind: 'occupancy',
        panelId: 'summary-bar',
        metricKey: 'summaryRender',
        changed: totalOcc !== before.totalOccupancy,
        match: (text) => text.includes(`Occupancy${numberFmt.format(totalOcc)} /`),
        ownGymOnly: false,
      },
      {
        kind: 'revenue',
        panelId: 'summary-bar',
        metricKey: 'summaryRender',
        changed: totalRev !== before.totalRevenue,
        match: (text) => text.includes(`Revenue${inrFmt.format(totalRev)}`),
        ownGymOnly: false,
      },
      {
        kind: 'occupancy',
        panelId: 'occupancy-card',
        metricKey: 'cardSettled',
        changed: gymOcc !== before.gymOccupancy,
        match: (text) => text.startsWith(`${numberFmt.format(gymOcc)}members`),
        ownGymOnly: true,
      },
      {
        kind: 'revenue',
        panelId: 'revenue-card',
        metricKey: 'cardSettled',
        changed: gymRev !== before.gymRevenue,
        match: (text) => text.startsWith(inrFmt.format(gymRev)),
        ownGymOnly: true,
      },
    ];

    for (const check of checks) {
      if (!check.changed) continue;
      const found = findDomMatch(dom, domCursor, check.panelId, burstStartMs, check.match);
      if (!found) {
        missingDomUpdates += 1;
        continue;
      }
      for (const item of burst) {
        if (
          kindOf(item) === check.kind &&
          (!check.ownGymOnly || item.payload.gym_id === selectedGymId)
        ) {
          metrics[check.kind][check.metricKey].push(
            found.entry.timeMs - Date.parse(item.payload.timestamp),
          );
        }
      }
    }
  }

  return {
    speed,
    seconds,
    timestampSource: 'event_payload_timestamp',
    events: events.length,
    bursts: bursts.length,
    missingDomUpdates,
    occupancy: {
      wsArrival: summarize(metrics.occupancy.wsArrival),
      summaryRender: summarize(metrics.occupancy.summaryRender),
      cardSettled: summarize(metrics.occupancy.cardSettled),
    },
    revenue: {
      wsArrival: summarize(metrics.revenue.wsArrival),
      summaryRender: summarize(metrics.revenue.summaryRender),
      cardSettled: summarize(metrics.revenue.cardSettled),
    },
  };
}

async function measureMultiClient(pages) {
  const baselines = await Promise.all(pages.map((page) => readProbeSlice(page)));
  await apiPost('/api/simulator/start', { speed: 10 });
  await sleep(8000);
  await apiPost('/api/simulator/stop');
  await sleep(1000);

  const [eventsA, eventsB] = await Promise.all(
    pages.map(async (page, idx) => {
      const { ws } = await readProbeSlice(page, baselines[idx].wsTotal, baselines[idx].domTotal);
      return ws.map((item) => JSON.stringify(item.payload));
    }),
  );

  const setA = new Set(eventsA);
  const setB = new Set(eventsB);
  const orderingMismatches = eventsA.reduce(
    (count, serialized, idx) => (serialized !== eventsB[idx] ? count + 1 : count),
    0,
  );

  return {
    clientA: eventsA.length,
    clientB: eventsB.length,
    aEventsMissingInB: eventsA.filter((serialized) => !setB.has(serialized)).length,
    bEventsMissingInA: eventsB.filter((serialized) => !setA.has(serialized)).length,
    duplicateEventsA: eventsA.length - setA.size,
    duplicateEventsB: eventsB.length - setB.size,
    orderingMismatches,
  };
}

async function measureGymSwitch(page, gyms) {
  const select = page.getByTestId('gym-select');
  const firstPaint = [];
  const settled = [];

  for (let idx = 0; idx < 20; idx += 1) {
    const targetGym = gyms[idx % gyms.length];
    const timing = await page.evaluate(
      ({ id, name, occPrefix }) =>
        new Promise((resolve, reject) => {
          const selectEl = document.querySelector('[data-testid="gym-select"]');
          const cardSection = () =>
            document.querySelector('[data-testid="occupancy-card"]')?.closest('section')
              ?.textContent || '';
          const startedMs = performance.now();
          let paintMs = null;

          selectEl.value = id;
          selectEl.dispatchEvent(new Event('change', { bubbles: true }));

          const checkFrame = () => {
            const elapsed = performance.now() - startedMs;
            if (elapsed > 5000) {
              reject(new Error(`Timed out waiting for gym switch to ${name}`));
              return;
            }
            if (paintMs === null && cardSection().includes(name)) {
              paintMs = elapsed;
            }
            const occText = document.querySelector('[data-testid="occupancy-card"]')?.textContent;
            if (paintMs !== null && occText?.startsWith(occPrefix)) {
              resolve({ paintMs, settledMs: elapsed });
              return;
            }
            requestAnimationFrame(checkFrame);
          };
          requestAnimationFrame(checkFrame);
        }),
      {
        id: targetGym.id,
        name: targetGym.name,
        occPrefix: `${numberFmt.format(targetGym.current_occupancy)}members`,
      },
    );
    firstPaint.push(timing.paintMs);
    settled.push(timing.settledMs);
    await sleep(150);
  }

  await select.selectOption(gyms[0].id);
  return { switches: 20, firstPaint: summarize(firstPaint), settled: summarize(settled) };
}

async function waitForAnomalyEvent(pages, eventType, gymId, startTimeMs) {
  await Promise.all(
    pages.map((page) =>
      page.waitForFunction(
        ({ type, targetGymId, minTime }) =>
          window.__rt.ws.some(
            (item) =>
              item.payload.type === type &&
              item.payload.gym_id === targetGymId &&
              item.timeMs > minTime,
          ),
        { type: eventType, targetGymId: gymId, minTime: startTimeMs },
        { timeout: 45_000, polling: 50 },
      ),
    ),
  );

  return Promise.all(
    pages.map(async (page) => {
      const { ws, dom } = await readProbeSlice(page);
      const wsEvent = ws.find(
        (item) =>
          item.payload.type === eventType &&
          item.payload.gym_id === gymId &&
          item.timeMs > startTimeMs,
      );
      if (!wsEvent) {
        throw new Error(`Missing ${eventType} WebSocket event for gym ${gymId}`);
      }
      const badgeMatch = findDomMatch(dom, 0, 'anomaly-badge', wsEvent.timeMs);
      if (!badgeMatch) {
        throw new Error(`Missing anomaly-badge DOM update after ${eventType}`);
      }
      return {
        wsArrival: Math.round(wsEvent.timeMs - startTimeMs),
        badgeRender: Math.round(badgeMatch.entry.timeMs - startTimeMs),
      };
    }),
  );
}

async function measureAnomalyLatency(pages) {
  const [gymId, capacityRaw] = runSql(
    "SELECT id || ',' || capacity FROM gyms WHERE name ILIKE '%Powai%'",
  ).split(',');
  if (!gymId || !capacityRaw) {
    throw new Error('Could not locate Powai gym for anomaly benchmark');
  }
  const targetOpenCount = Math.floor(Number(capacityRaw) * 0.9) + 1;
  let insertedIds = [];

  try {
    const rawIds = runSql(
      `WITH inserted AS (
         INSERT INTO checkins (member_id, gym_id, checked_in)
         SELECT id, gym_id, now()
         FROM members m
         WHERE gym_id = :'gym_id'
           AND status = 'active'
           AND NOT EXISTS (
             SELECT 1 FROM checkins c WHERE c.member_id = m.id AND c.checked_out IS NULL
           )
         LIMIT (:'target_count')::int - (
           SELECT count(*) FROM checkins WHERE gym_id = :'gym_id' AND checked_out IS NULL
         )
         RETURNING id
       )
       SELECT COALESCE(string_agg(id::text, ','), '') FROM inserted`,
      { gym_id: gymId, target_count: targetOpenCount },
    );

    insertedIds = rawIds
      .split(',')
      .map((value) => value.trim())
      .filter((value) => /^\d+$/.test(value));

    if (insertedIds.length === 0) {
      throw new Error('Failed to insert Powai check-ins for capacity breach test');
    }

    const detectStartMs = Date.now();
    const detect = await waitForAnomalyEvent(pages, 'ANOMALY_DETECTED', gymId, detectStartMs);

    runSql(
      `UPDATE checkins SET checked_out = now() WHERE id = ANY(ARRAY[${insertedIds.join(',')}]::bigint[])`,
    );

    const resolveStartMs = Date.now();
    const resolve = await waitForAnomalyEvent(pages, 'ANOMALY_RESOLVED', gymId, resolveStartMs);

    return {
      gym: 'Powai',
      trigger: `${targetOpenCount} open sessions (> 90 % of capacity) committed`,
      detect,
      resolve,
    };
  } finally {
    if (insertedIds.length > 0) {
      runSql(`DELETE FROM checkins WHERE id = ANY(ARRAY[${insertedIds.join(',')}]::bigint[])`);
    }
  }
}

async function measureDismissal(page) {
  await page.getByTestId('tab-anomalies').click();
  const dismissButtons = page.getByRole('button', { name: 'Dismiss' });
  let insertedAnomalyId = '';

  try {
    if ((await dismissButtons.count()) === 0) {
      insertedAnomalyId = runSql(
        `INSERT INTO anomalies (gym_id, type, severity, message)
         SELECT id, 'zero_checkins', 'warning', 'Latency probe'
         FROM gyms WHERE name ILIKE '%Koramangala%'
         ON CONFLICT (gym_id, type) WHERE resolved = FALSE DO NOTHING
         RETURNING id`,
      );
    }

    await dismissButtons.first().waitFor({ timeout: 5000 });
    const row = page.locator('tr', { has: dismissButtons }).first();
    const gymName = await row.locator('td').first().innerText();

    const startedMs = Date.now();
    await row.getByRole('button', { name: 'Dismiss' }).click();
    await page.getByRole('button', { name: 'Confirm' }).click();
    await page
      .locator('tr', { hasText: gymName })
      .getByText('Dismissed')
      .first()
      .waitFor({ timeout: 5000 });
    const uiConfirmToDismissedMs = Date.now() - startedMs;

    const anomalies = await apiFetch('/api/anomalies');
    const critical = anomalies.find((item) => item.severity === 'critical');
    const criticalDismissStatus = critical
      ? (await fetch(`${BASE_URL}/api/anomalies/${critical.id}/dismiss`, { method: 'PATCH' }))
          .status
      : null;

    await page.getByTestId('tab-dashboard').click();
    return {
      gym: gymName,
      uiConfirmToDismissedMs,
      apiDismissed: anomalies.some((item) => item.gym_name === gymName && item.dismissed),
      criticalDismissStatus,
    };
  } finally {
    if (/^[0-9a-f-]{36}$/i.test(insertedAnomalyId)) {
      runSql("DELETE FROM anomalies WHERE id = :'anomaly_id'", { anomaly_id: insertedAnomalyId });
    }
  }
}

async function measureReset(pages) {
  await apiPost('/api/simulator/start', { speed: 10 });
  await sleep(4000);
  const startedMs = Date.now();
  await pages[0].getByTestId('sim-reset').click();
  await pages[0].getByTestId('summary-bar').getByText(/^0 \//).waitFor({ timeout: 5000 });
  const clickingClientMs = Date.now() - startedMs;
  const openAfterReset = Number(runSql('SELECT count(*) FROM checkins WHERE checked_out IS NULL'));
  const otherSummary = await pages[1].getByTestId('summary-bar').innerText();
  return {
    openAfterReset,
    clickingClientMs,
    otherClientSummary: otherSummary.split('\n').slice(0, 2).join(' '),
  };
}

async function measureReconnect(pages) {
  const startedMs = Date.now();
  execFileSync('docker', ['compose', 'restart', 'backend'], { cwd: ROOT_DIR, stdio: 'ignore' });
  const backendRestartMs = Date.now() - startedMs;

  const wsOpenAgainMs = await Promise.all(
    pages.map(async (page) => {
      await page.waitForFunction(
        () => document.querySelector('[data-testid="ws-status"]')?.dataset.status === 'open',
        null,
        { timeout: 60_000 },
      );
      return Date.now() - startedMs;
    }),
  );

  const before = await Promise.all(pages.map(async (page) => (await readProbeSlice(page)).wsTotal));
  await apiPost('/api/simulator/start', { speed: 5 });
  await sleep(4000);
  await apiPost('/api/simulator/stop');
  const eventsAfterReconnect = await Promise.all(
    pages.map(async (page, idx) => (await readProbeSlice(page)).wsTotal - before[idx]),
  );

  return { backendRestartMs, wsOpenAgainMs, eventsAfterReconnect };
}

function evaluateThresholds(report) {
  const failures = [];
  const requiredEvents = [
    'ANOMALY_DETECTED',
    'ANOMALY_RESOLVED',
    'CHECKIN_EVENT',
    'CHECKOUT_EVENT',
    'PAYMENT_EVENT',
  ];

  for (const run of report.live) {
    if (run.missingDomUpdates > 0) {
      failures.push(`live(${run.speed}x): ${run.missingDomUpdates} missing DOM updates`);
    }
    if (run.occupancy.summaryRender.n === 0 || run.occupancy.cardSettled.n === 0) {
      failures.push(`live(${run.speed}x): missing occupancy samples`);
    }
    if ((run.occupancy.cardSettled.max ?? Infinity) > 1000) {
      failures.push(
        `live(${run.speed}x): occupancy max ${run.occupancy.cardSettled.max}ms > 1000ms`,
      );
    }
    if (run.revenue.summaryRender.n === 0) {
      failures.push(`live(${run.speed}x): missing revenue summary samples`);
    }
    if ((run.revenue.summaryRender.max ?? Infinity) > 2000) {
      failures.push(`live(${run.speed}x): revenue max ${run.revenue.summaryRender.max}ms > 2000ms`);
    }
  }

  if (report.multiClient.aEventsMissingInB > 0 || report.multiClient.bEventsMissingInA > 0) {
    failures.push('multiClient: missing WebSocket events between clients');
  }
  if (report.multiClient.orderingMismatches > 0) {
    failures.push(`multiClient: ${report.multiClient.orderingMismatches} ordering mismatches`);
  }
  if ((report.gymSwitch.settled.max ?? Infinity) > 500) {
    failures.push(`gymSwitch: max ${report.gymSwitch.settled.max}ms > 500ms`);
  }
  if (report.anomaly.detect.some((item) => item.badgeRender > 30_000)) {
    failures.push('anomaly: detection exceeded 30000ms');
  }
  if (report.reset.openAfterReset !== 0) {
    failures.push(`reset: ${report.reset.openAfterReset} open sessions remained`);
  }
  if (report.reconnect.eventsAfterReconnect.some((count) => count <= 0)) {
    failures.push('reconnect: no events received after backend restart');
  }
  for (const type of requiredEvents) {
    if (!report.eventTypesSeen.includes(type)) {
      failures.push(`eventTypesSeen: missing ${type}`);
    }
  }
  return failures;
}

async function main() {
  ensureIsolatedEnv();
  const browser = await chromium.launch({ headless: true });

  try {
    await apiPost('/api/simulator/stop');
    const pages = [await openClient(browser)];
    const gyms = await apiFetch('/api/gyms');
    const bandra = gyms.find((gym) => gym.name.includes('Bandra'));
    if (!bandra) throw new Error('Bandra gym not found');

    await pages[0].getByTestId('gym-select').selectOption(bandra.id);

    const report = {
      measuredAt: new Date().toISOString(),
      baseUrl: BASE_URL,
      live: [
        await measureLiveLatency(pages[0], bandra.id, 1, 45),
        await measureLiveLatency(pages[0], bandra.id, 10, 20),
      ],
    };

    pages.push(await openClient(browser));
    report.multiClient = await measureMultiClient(pages);
    report.gymSwitch = await measureGymSwitch(pages[0], await apiFetch('/api/gyms'));
    report.anomaly = await measureAnomalyLatency(pages);
    report.dismiss = await measureDismissal(pages[0]);
    report.reset = await measureReset(pages);
    report.reconnect = await measureReconnect(pages);
    report.eventTypesSeen = [
      ...new Set((await readProbeSlice(pages[0])).ws.map((item) => item.payload.type)),
    ].sort();
    report.failures = evaluateThresholds(report);
    report.passed = report.failures.length === 0;

    fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
    fs.writeFileSync(OUTPUT_PATH, `${JSON.stringify(report, null, 2)}\n`);
    console.log(JSON.stringify(report, null, 2));

    if (!report.passed) {
      process.exitCode = 1;
    }
  } finally {
    await apiPost('/api/simulator/stop').catch(() => {});
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
