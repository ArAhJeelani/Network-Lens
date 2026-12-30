// Runs Vitest from the canonical project path. Windows shells may report the
// drive as 'c:' or 'C:'; Vitest treats those as two different copies of itself
// and fails with "failed to find the current suite".
import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import path from 'node:path';

const root = realpathSync.native(path.join(import.meta.dirname, '..'));
const vitest = path.join(root, 'node_modules', 'vitest', 'vitest.mjs');
const result = spawnSync(process.execPath, [vitest, ...process.argv.slice(2)], {
  cwd: root,
  stdio: 'inherit',
});
process.exit(result.status ?? 1);
