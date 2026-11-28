/* eslint-disable no-console */
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '../..');
const RESULTS_DIR = path.join(ROOT, 'benchmarks/results');

function getDatabaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const cfg = JSON.parse(
    execFileSync('docker', ['compose', 'config', '--format', 'json'], {
      cwd: ROOT,
      encoding: 'utf8',
    }),
  );
  const env = cfg.services.db.environment;
  const port = cfg.services.db.ports[0].published;
  return `postgres://${env.POSTGRES_USER}:${env.POSTGRES_PASSWORD}@127.0.0.1:${port}/${env.POSTGRES_DB}`;
}

process.env.DATABASE_URL = getDatabaseUrl();
const { createPool } = require('../src/db/pool');
const { BENCHMARKS } = require('../src/db/specQueries');

function parseExecTime(text) {
  const m = text.match(/Execution Time:\s+([0-9.]+)\s+ms/);
  return m ? Number(m[1]) : null;
}

// Same conditions for every endpoint: 30 warm-up requests, then 300 sequential keep-alive requests.
async function measureEndpoint(url, runs = 300) {
  for (let i = 0; i < 30; i += 1) await (await fetch(url)).arrayBuffer();
  const times = [];
  for (let i = 0; i < runs; i += 1) {
    const start = performance.now();
    const res = await fetch(url);
    await res.arrayBuffer();
    times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  const round = (x) => Number(x.toFixed(2));
  return {
    runs,
    avg: round(times.reduce((sum, t) => sum + t, 0) / runs),
    p50: round(times[Math.floor(runs * 0.5)]),
    p95: round(times[Math.floor(runs * 0.95)]),
    max: round(times[runs - 1]),
  };
}

async function main() {
  fs.mkdirSync(RESULTS_DIR, { recursive: true });
  const pool = createPool(getDatabaseUrl());

  try {
    const { rows } = await pool.query("SELECT id FROM gyms WHERE name ILIKE '%Bandra%' LIMIT 1");
    const bandraId = rows[0].id;

    const summary = [];
    for (const q of BENCHMARKS) {
      const params = q.sql.includes('$1') ? [bandraId] : [];
      const explainSql = `EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT) ${q.sql}`;

      // Warm-up
      await pool.query(explainSql, params);

      const runs = [];
      for (let i = 0; i < 5; i += 1) {
        const res = await pool.query(explainSql, params);
        const text = res.rows.map((r) => r['QUERY PLAN']).join('\n');
        runs.push({ text, timeMs: parseExecTime(text) });
      }
      runs.sort((a, b) => (a.timeMs ?? 0) - (b.timeMs ?? 0));
      const med = runs[2];

      if (/Seq Scan on (checkins|payments)\b/.test(med.text)) {
        throw new Error(`Forbidden Seq Scan in ${q.id}:\n${med.text}`);
      }

      const header = `-- ${q.id}: ${q.name}\n-- Target: < ${q.targetMs} ms | Required index: ${q.index}\n\n`;
      fs.writeFileSync(
        path.join(RESULTS_DIR, `${q.id.toLowerCase()}.txt`),
        header + med.text + '\n',
      );

      summary.push({
        id: q.id,
        name: q.name,
        targetMs: q.targetMs,
        measuredMs: med.timeMs,
        passed: med.timeMs !== null && med.timeMs < q.targetMs,
        index: q.index,
      });
    }

    const backendPort = process.env.BACKEND_PORT || 3001;
    const liveLatency = await measureEndpoint(
      `http://127.0.0.1:${backendPort}/api/gyms/${bandraId}/live`,
    );
    const crossLatency = await measureEndpoint(
      `http://127.0.0.1:${backendPort}/api/analytics/cross-gym`,
    );

    const report = { queries: summary, endpoints: { live: liveLatency, crossGym: crossLatency } };
    fs.writeFileSync(path.join(RESULTS_DIR, 'summary.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
