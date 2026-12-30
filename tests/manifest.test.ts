import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const manifest = JSON.parse(readFileSync('public/manifest.json', 'utf8'));

it('requests no permissions and no host access', () => {
  expect(manifest.manifest_version).toBe(3);
  for (const key of [
    'permissions',
    'optional_permissions',
    'host_permissions',
    'content_scripts',
  ]) {
    expect(manifest).not.toHaveProperty(key);
  }
});

it('references files that exist', () => {
  expect(existsSync(manifest.devtools_page)).toBe(true);
  for (const icon of Object.values<string>(manifest.icons)) {
    expect(existsSync(`public/${icon}`), icon).toBe(true);
  }
});
