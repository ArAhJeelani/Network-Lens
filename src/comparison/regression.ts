import type { Options, Rule, Reading, Classification } from './types';
import type { Summary } from './aggregation';
export const options: Options = {
  routes: [],
  fingerprints: false,
  rules: {
    count: { absolute: 5, relative: 15 },
    bytes: { absolute: 100000, relative: 15 },
    median: { absolute: 50, relative: 20 },
    p95: { absolute: 100, relative: 20 },
    networkFailures: { absolute: 1, relative: 0 },
    errors: { absolute: 1, relative: 0 },
    errorRate: { absolute: 0, relative: 0 },
    duplicates: { absolute: 3, relative: 0 },
  },
};
export function delta(a: Reading, b: Reading) {
  return a === null || b === null ? null : b - a;
}
export function change(metric: string, a: Reading, b: Reading, rule?: Rule, reason = '') {
  const difference = reason ? null : delta(a, b);
  const percent = difference === null || !a ? null : (difference / a) * 100;
  let classification: Classification = 'Inconclusive';
  const direction =
    difference === null ? 'Unknown' : difference === 0 ? 'Flat' : difference > 0 ? 'Up' : 'Down';
  if (!reason && difference !== null) {
    const material =
      !rule ||
      (Math.abs(difference) >= rule.absolute &&
        Math.abs(difference) * 100 >= Math.abs(a!) * rule.relative);
    classification =
      !difference || !material
        ? 'Unchanged'
        : !rule
          ? 'Inconclusive'
          : difference > 0
            ? 'Regressed'
            : 'Improved';
  }
  return {
    metric,
    baseline: a,
    candidate: b,
    difference,
    percent,
    direction,
    classification,
    threshold: rule ?? null,
    evidence:
      reason ||
      (difference === null
        ? 'Measurement unavailable'
        : !rule && difference
          ? 'Context only · no directional rule'
          : !a && b
            ? b + ' new ' + metric
            : 'Observed pair'),
    confidence: classification === 'Inconclusive' ? 'Low' : 'Medium',
  };
}
export const keys = [
  'count',
  'successful',
  'failed',
  'networkFailures',
  'redirects',
  'bytes',
  'mean',
  'median',
  'p75',
  'p95',
  'p99',
  'errors',
  'errorRate',
  'duplicates',
  'span',
] as const;
export function compareMetrics(a: Summary, b: Summary, c: Options, incompatible = false) {
  const changes = keys.map((k) => {
    const partial = k === 'bytes' && (a.missing || b.missing);
    const sparse =
      ['mean', 'median', 'p75', 'p95', 'p99'].includes(k) &&
      (a.samples < a.count || b.samples < b.count);
    const unclear =
      ['successful', 'failed', 'networkFailures', 'redirects', 'errors', 'errorRate'].includes(k) &&
      (a.unknown || b.unknown);
    const reason = partial
      ? 'Incomplete transfer totals'
      : sparse
        ? 'Missing durations'
        : unclear
          ? 'Unknown statuses'
          : k === 'duplicates' && incompatible
            ? 'Different analysis settings'
            : '';
    return change(
      k,
      k === 'bytes' ? a.knownBytes : a[k],
      k === 'bytes' ? b.knownBytes : b[k],
      c.rules[k],
      reason,
    );
  });
  for (const category of ['Duplicate', 'Latency', 'Size', 'Frequency', 'HTTP']) {
    const count = (s: Summary) => (s.findings ? (s.findings[category] ?? 0) : null);
    changes.push(
      change(
        category + ' findings',
        count(a),
        count(b),
        c.rules[category],
        incompatible ? 'Different analysis settings' : '',
      ),
    );
  }
  return changes;
}
export function recommendation(metric: string) {
  if (metric === 'bytes') return 'Inspect large responses, caching and compression.';
  if (metric === 'networkFailures')
    return 'Check connectivity, cancellations and browser blocking.';
  if (metric === 'errors' || metric === 'errorRate')
    return 'Review status codes, retry behavior and authentication flows.';
  if (metric === 'count' || metric === 'duplicates')
    return 'Check polling, repeated fetches and scenario length.';
  return 'Inspect timing phases and repeat under matching conditions.';
}
