import { percentile, durations } from '../analysis/statistics';
import type { Row } from '../analysis/types';
import type { Session, Signal, Reading, Profile } from './types';
export function associations(signals: Signal[] | null) {
  if (!signals) return null;
  const index = new Map<string, Signal[]>();
  for (const s of signals)
    for (const id of s.ids) {
      const list = index.get(id);
      if (list) list.push(s);
      else index.set(id, [s]);
    }
  return index;
}
export function summarize(rows: readonly Row[], index: ReturnType<typeof associations>) {
  const times = durations(rows),
    signals = new Set<Signal>();
  let knownBytes = 0,
    missing = 0,
    errors = 0,
    successful = 0,
    failed = 0,
    redirects = 0,
    unknown = 0,
    first = Infinity,
    last = -Infinity;
  for (const r of rows) {
    if (r.transferSize === null) missing++;
    else knownBytes += r.transferSize;
    if (r.status === null) {
      if (r.networkFailure) failed++;
      else unknown++;
    } else if (r.status >= 400) {
      errors++;
      failed++;
    } else if (r.status >= 300 && r.status !== 304) redirects++;
    else if (r.status >= 200 && r.status < 300) successful++;
    if (r.startedAt !== null) {
      first = Math.min(first, r.startedAt);
      if (r.duration !== null) last = Math.max(last, r.startedAt + r.duration);
    }
    if (index) for (const s of index.get(r.id) ?? []) signals.add(s);
  }
  const findings: Record<string, number> = {};
  let duplicates = 0;
  for (const s of signals) {
    findings[s.category] = (findings[s.category] ?? 0) + 1;
    if (s.category === 'Duplicate') duplicates += s.ids.length - 1;
  }
  const count = rows.length;
  return {
    count,
    successful,
    failed,
    networkFailures: failed - errors,
    redirects,
    unknown,
    knownBytes,
    missing,
    bytes: missing ? null : knownBytes,
    samples: times.length,
    mean: times.length ? times.reduce((a, b) => a + b, 0) / times.length : null,
    min: times[0] ?? null,
    max: times.at(-1) ?? null,
    median: percentile(times, 0.5),
    p75: percentile(times, 0.75),
    p95: percentile(times, 0.95),
    p99: percentile(times, 0.99),
    errors,
    errorRate: count && !unknown ? (100 * errors) / count : null,
    span: last >= first ? last - first : null,
    findings: index ? findings : null,
    duplicates: index ? duplicates : null,
  };
}
export type Summary = ReturnType<typeof summarize>;
export const example = {
  count: 80,
  bytes: 1500000,
  scriptBytes: 350000,
  imageBytes: 600000,
  apiMedian: 350,
  p95: 1200,
  errors: 0,
  duplicates: 2,
};
export function evaluate(
  s: Session,
  profile?: Profile,
  summary = summarize(s.rows, associations(s.signals)),
) {
  if (!profile?.enabled) return [];
  const byType = (pattern: RegExp) =>
    s.rows.filter((r) => pattern.test(r.resourceType ?? '') || pattern.test(r.mimeType ?? ''));
  const transfer = (pattern: RegExp) => {
    const list = byType(pattern);
    return list.some((r) => r.transferSize === null) ||
      s.rows.some((r) => !r.resourceType && !r.mimeType)
      ? null
      : list.reduce((sum, r) => sum + r.transferSize!, 0);
  };
  const api = byType(/^(fetch|xhr)$|json/i);
  const values: Record<string, Reading> = {
    count: summary.count,
    bytes: summary.bytes,
    scriptBytes: transfer(/^script$|javascript|ecmascript/i),
    imageBytes: transfer(/^image/i),
    apiMedian: api.some((r) => r.duration === null) ? null : percentile(durations(api), 0.5),
    p95: summary.samples === summary.count ? summary.p95 : null,
    errors: summary.unknown ? null : summary.errors,
    duplicates: s.rows.some(
      (r) =>
        (r.method === 'GET' || r.method === 'HEAD') &&
        r.status === 200 &&
        !r.cached &&
        r.transferSize !== 0 &&
        ((!r.repeatClass && !r.identity) || r.startedAt === null || !r.navigation),
    )
      ? null
      : summary.duplicates,
  };
  return Object.entries(profile.limits).map(([metric, limit]) => {
    const value = !summary.count && metric !== 'count' ? null : (values[metric] ?? null);
    return {
      profile: profile.name,
      metric,
      limit,
      value,
      difference: value === null ? null : value - limit,
      used: value === null || limit === 0 ? null : (100 * value) / limit,
      status: value === null ? 'Insufficient data' : value > limit ? 'Fail' : 'Pass',
    };
  });
}
