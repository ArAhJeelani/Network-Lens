import type { Row } from '../analysis/types';
import type { Options, Bucket } from './types';
function classify(row: Row, c: Options) {
  const method = row.method ?? '?',
    type = row.resourceType ?? 'unknown';
  let path = row.pathname,
    level = row.queryHidden || row.queryHidden === undefined ? 'Endpoint' : 'Exact observable';
  const ambiguous =
    !row.method ||
    !row.resourceType ||
    !path ||
    !row.hostname ||
    path.includes('[redacted]') ||
    !row.url.endsWith(path);
  const origin = path && row.url.endsWith(path) ? row.url.slice(0, -path.length) : '';
  for (const route of c.routes) {
    const [verb, pattern] = route.trim().split(/\s+/);
    if (verb !== method || !pattern?.startsWith('/') || !pattern.includes(':')) continue;
    const parts = pattern.split('/'),
      actual = path.split('/');
    if (
      parts.length === actual.length &&
      parts.every((p, i) => p === actual[i] || (p.startsWith(':') && actual[i]))
    ) {
      path = pattern;
      level = 'Route';
      break;
    }
  }
  if (c.fingerprints && ['script', 'stylesheet'].includes(type)) {
    const key = path.replace(/\.[a-f0-9]{6,32}\.(js|css)$/i, '.[build].$1');
    if (key !== path) {
      path = key;
      level = 'Asset pattern';
    }
  }
  return {
    name: origin + path,
    method,
    type,
    domain: row.hostname,
    level,
    ambiguous: ambiguous || !origin,
  };
}
export function match(left: readonly Row[], right: readonly Row[], options: Options) {
  const map = new Map<string, Bucket>();
  for (const side of ['left', 'right'] as const) {
    for (const row of side === 'left' ? left : right) {
      const info = classify(row, options);
      const key = JSON.stringify([info.method, info.name, info.type]);
      let group = map.get(key);
      if (!group) {
        group = { ...info, left: [], right: [] };
        map.set(key, group);
      }
      if (info.level === 'Endpoint') group.level = info.level;
      group.ambiguous ||= info.ambiguous;
      group[side].push(row);
    }
  }
  return [...map.values()];
}
