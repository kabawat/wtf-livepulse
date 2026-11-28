/* eslint-disable no-console */
/* global process */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const RESULTS_DIR = path.join(ROOT, 'benchmarks/results');
const SHOTS_DIR = path.join(ROOT, 'benchmarks/screenshots');

async function main() {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1100, height: 600 } });

  try {
    for (let i = 1; i <= 6; i += 1) {
      const txtPath = path.join(RESULTS_DIR, `q${i}.txt`);
      const text = fs.readFileSync(txtPath, 'utf8');
      const escaped = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

      await page.setContent(`
        <!doctype html>
        <html>
          <body style="margin:0;padding:24px;background:#0d0d1a;color:#e2e8f0;font-family:'JetBrains Mono',monospace;">
            <div style="border:1px solid #2a2a44;border-radius:12px;background:#1a1a2e;padding:20px;">
              <div style="color:#14b8a6;font-size:13px;font-weight:700;margin-bottom:12px;">
                PostgreSQL 15 — EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT)
              </div>
              <pre style="margin:0;font-size:13px;line-height:1.5;white-space:pre-wrap;">${escaped}</pre>
            </div>
          </body>
        </html>
      `);
      const box = await page.locator('body > div').boundingBox();
      await page.setViewportSize({
        width: 1100,
        height: Math.max(300, Math.ceil(box.height + 48)),
      });
      await page.screenshot({ path: path.join(SHOTS_DIR, `q${i}.png`) });
      console.log(`Saved benchmarks/screenshots/q${i}.png`);
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
