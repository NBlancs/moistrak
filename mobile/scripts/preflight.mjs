/**
 * Runs MOISTRAK's release quality gate across backend and mobile:
 *   1. backend typecheck + tests
 *   2. mobile typecheck + lint + tests
 *
 * Uses `realpathSync.native` as `cwd` so drive-letter casing on Windows
 * matches Vite/Vitest's normalized project root cleanly.
 */
import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const mobileRoot = realpathSync.native(resolve(dirname(fileURLToPath(import.meta.url)), '..'));
const backendRoot = realpathSync.native(resolve(mobileRoot, '..', 'backend'));
const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';

const steps = [
  ['backend typecheck', backendRoot, ['run', 'typecheck']],
  ['backend tests', backendRoot, ['test']],
  ['mobile typecheck', mobileRoot, ['run', 'typecheck']],
  ['mobile lint', mobileRoot, ['run', 'lint']],
  ['mobile tests', mobileRoot, ['test']],
];

for (const [label, cwd, args] of steps) {
  console.log(`\n==> ${label}`);
  const result = spawnSync(npmCmd, args, {
    cwd,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (result.status !== 0) {
    console.error(`\nPreflight failed at step: ${label}`);
    process.exit(result.status ?? 1);
  }
}

console.log('\nAll preflight checks passed.');
