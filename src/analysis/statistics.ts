import { endpoint, group, type Row } from './types';
// Input sorted ascending.
export function percentile(values: readonly number[], p: number) {
  if (!values.length) return null;
  const i = (values.length - 1) * p,
    lo = Math.floor(i);
  return values[lo]! + (values[Math.ceil(i)]! - values[lo]!) * (i - lo);
}
export function durations(rows: readonly Row[]) {
  return rows
    .map((r) => r.duration)
    .filter((x): x is number => x !== null)
    .sort((a, b) => a - b);
}
export function statistics(rows: readonly Row[]) {
  const times = durations(rows);
  const p = (fraction: number) => percentile(times, fraction);
  let successful = 0,
    failed = 0,
    redirects = 0,
    unknown = 0,
    other = 0,
    bytes = 0,
    missing = 0;
  for (const r of rows) {
    const s = r.status;
    if (s === null) {
      if (r.networkFailure) failed++;
      else unknown++;
    } else if (s >= 400) failed++;
    else if (s >= 300 && s !== 304) redirects++;
    else if (s >= 200 && s < 300) successful++;
    else other++;
    if (r.transferSize === null) missing++;
    else bytes += r.transferSize;
  }
  const counts = (key: (r: Row) => string) =>
    Array.from(group(rows, key), ([name, list]) => ({ name, count: list.length }));
  const top = (key: 'duration' | 'transferSize') =>
    rows
      .filter((r) => r[key] !== null)
      .sort((a, b) => b[key]! - a[key]!)
      .slice(0, 10);
  const byType = Array.from(
    group(rows, (r) => r.resourceType ?? 'Unknown'),
    ([name, list]) => ({
      name,
      count: list.length,
      bytes: list.reduce((sum, r) => sum + (r.transferSize ?? 0), 0),
      missing: list.filter((r) => r.transferSize === null).length,
    }),
  );
  return {
    total: rows.length,
    successful,
    failed,
    redirects,
    unknown,
    other,
    bytes,
    missing,
    byType,
    byDomain: counts((r) => r.hostname),
    frequent: counts(endpoint)
      .sort((a, b) => b.count - a.count)
      .slice(0, 10),
    slowest: top('duration'),
    largest: top('transferSize'),
    mean: times.length ? times.reduce((a, b) => a + b, 0) / times.length : null,
    min: p(0),
    median: p(0.5),
    p75: p(0.75),
    p90: p(0.9),
    p95: p(0.95),
    p99: p(0.99),
    max: p(1),
  };
}
