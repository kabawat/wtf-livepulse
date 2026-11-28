import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));

async function isUp(url) {
  try {
    return (await fetch(`${url}/health`)).ok;
  } catch {
    return false;
  }
}

export default async function globalSetup(config) {
  const { baseURL } = config.projects[0].use;
  if (await isUp(baseURL)) return;
  execFileSync('docker', ['compose', 'up', '-d', '--build', '--wait'], {
    cwd: root,
    stdio: 'inherit',
  });
}
