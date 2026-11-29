import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

function psql(args) {
  const composeArgs = ['compose'];
  if (process.env.COMPOSE_PROJECT_NAME) {
    composeArgs.push('-p', process.env.COMPOSE_PROJECT_NAME);
  }
  composeArgs.push(
    'exec',
    '-T',
    'db',
    'psql',
    '-U',
    process.env.POSTGRES_USER || 'wtf',
    '-d',
    process.env.POSTGRES_DB || 'wtf_livepulse',
    ...args,
  );
  return execFileSync('docker', composeArgs, { cwd: ROOT, encoding: 'utf8' });
}

test.describe('WTF LivePulse E2E', () => {
  test('1. Dashboard loads 10 gyms with live WS, zero console errors, and fits 1280px', async ({
    page,
  }) => {
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto('/');
    await expect(page.getByTestId('ws-status').first()).toHaveAttribute('data-status', 'open', {
      timeout: 10000,
    });

    const options = page.getByTestId('gym-select').locator('option');
    await expect(options).toHaveCount(10);

    const bodyText = await page.locator('body').innerText();
    expect(bodyText).not.toContain('undefined');
    expect(bodyText).not.toContain('NaN');

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);
    expect(errors).toEqual([]);
  });

  test('2. Switching gym from Bandra West to Velachery updates occupancy and color threshold', async ({
    page,
  }) => {
    await page.goto('/');
    const select = page.getByTestId('gym-select');
    await expect(select.locator('option')).toHaveCount(10);

    const bandraVal = await select
      .locator('option', { hasText: 'Bandra West' })
      .getAttribute('value');
    const velacheryVal = await select
      .locator('option', { hasText: 'Velachery' })
      .getAttribute('value');

    await select.selectOption(bandraVal);
    await expect(page.getByTestId('occupancy-pct')).toHaveClass(/text-crit/, { timeout: 2000 });

    await select.selectOption(velacheryVal);
    await expect(page.getByTestId('occupancy-pct')).toHaveText('0.0%', { timeout: 2000 });
    await expect(page.getByTestId('occupancy-pct')).toHaveClass(/text-ok/);
  });

  test('3. Starting simulator emits live check-in/out event to activity feed within 3s', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByTestId('ws-status').first()).toHaveAttribute('data-status', 'open', {
      timeout: 10000,
    });

    const feed = page.getByTestId('activity-feed');
    const beforeFirst = await feed.locator('li').first().innerText();

    const toggle = page.getByTestId('sim-toggle');
    if ((await toggle.innerText()).trim() === 'Start') {
      await toggle.click();
    }

    await expect(async () => {
      const afterFirst = await feed.locator('li').first().innerText();
      expect(afterFirst).not.toBe(beforeFirst);
    }).toPass({ timeout: 5000 });

    if ((await toggle.innerText()).trim() === 'Pause') {
      await toggle.click();
    }
  });

  test('4. Anomaly inserted into PostgreSQL increments badge via WebSocket NOTIFY', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByTestId('ws-status').first()).toHaveAttribute('data-status', 'open', {
      timeout: 10000,
    });
    await expect(page.getByTestId('gym-select').locator('option')).toHaveCount(10);

    const badge = page.getByTestId('anomaly-badge');
    await expect(badge).not.toHaveText('0', { timeout: 5000 });
    const initialCount = Number(await badge.innerText());

    const rawOut = psql([
      '-tAc',
      "INSERT INTO anomalies (gym_id, type, severity, message) SELECT id, 'zero_checkins', 'warning', 'E2E test anomaly' FROM gyms WHERE name ILIKE '%Powai%' ON CONFLICT (gym_id, type) WHERE resolved = FALSE DO NOTHING RETURNING id;",
    ]);
    const insertedId = rawOut
      .split('\n')
      .map((l) => l.trim())
      .find((l) => /^[0-9a-f-]{36}$/i.test(l));

    if (insertedId) {
      await expect(badge).toHaveText(String(initialCount + 1), { timeout: 3000 });
      psql(['-c', `DELETE FROM anomalies WHERE id = '${insertedId}';`]);
    }

    await page.getByTestId('tab-analytics').click();
    await expect(page.getByTestId('heatmap')).toBeVisible({ timeout: 5000 });
    await expect(page.getByTestId('cross-gym-chart')).toBeVisible({ timeout: 5000 });

    await page.getByTestId('tab-anomalies').click();
    await expect(page.getByTestId('anomaly-table')).toBeVisible({ timeout: 5000 });
  });

  test('5. Disconnected WS shows red DISCONNECTED dot and API failure shows in-panel error', async ({
    page,
  }) => {
    await page.route('**/api/gyms', (route) =>
      route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: { message: 'DB offline' } }),
      }),
    );
    await page.routeWebSocket('**/ws', (ws) => {
      ws.close();
    });

    await page.goto('/');
    await expect(page.getByTestId('ws-status').first()).toHaveAttribute('data-status', 'closed', {
      timeout: 5000,
    });
    await expect(page.getByRole('alert').first()).toContainText('DB offline', { timeout: 5000 });
  });
});
