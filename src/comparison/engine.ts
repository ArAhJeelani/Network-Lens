import { group } from '../analysis/types';
import { match } from './matching';
import { associations, evaluate, summarize, type Summary } from './aggregation';
import { compareMetrics, change, delta, options, recommendation } from './regression';
import type { Options, Session, Classification } from './types';
export function quality(a: Session, b: Session) {
  const warnings = [
    'One pair of recordings cannot establish statistical significance or causality. More activity may be intentional.',
  ];
  const left = a.meta,
    right = b.meta;
  for (const key of [
    'origin',
    'scenario',
    'network',
    'cache',
    'device',
    'browser',
    'environment',
    'engine',
    'strict',
  ] as const) {
    if (left[key] !== right[key])
      warnings.push(
        'Different ' +
          key +
          ' conditions.' +
          (key === 'cache' ? ' Cache reuse can change transferred bytes.' : ''),
      );
  }
  if ([left, right].some((m) => !m.network || !m.cache || !m.scenario))
    warnings.push('Some recording conditions are unspecified.');
  if (left.duration === null || right.duration === null)
    warnings.push('Recording duration unavailable.');
  else if (Math.max(left.duration, right.duration) > 1.25 * Math.min(left.duration, right.duration))
    warnings.push('Unequal recording lengths can distort request counts.');
  if (JSON.stringify(left.config) !== JSON.stringify(right.config))
    warnings.push('Different diagnostic configurations.');
  if (!a.signals || !b.signals)
    warnings.push('Diagnostic evidence missing. Reanalyze both to compare findings.');
  return warnings;
}
function breakdown(a: Session, b: Session, key: 'hostname' | 'resourceType') {
  const buckets = (s: Session) => group(s.rows, (r) => r[key] ?? 'Unknown');
  const l = buckets(a),
    r = buckets(b);
  return [...new Set([...l.keys(), ...r.keys()])].sort().map((name) => {
    const left = summarize(l.get(name) ?? [], null),
      right = summarize(r.get(name) ?? [], null);
    return {
      name,
      left,
      right,
      count: delta(left.count, right.count),
      bytes: delta(left.bytes, right.bytes),
    };
  });
}
export function compareSessions(a: Session, b: Session, c: Options = options) {
  const begin = performance.now();
  const buckets = match(a.rows, b.rows, c);
  const matched = performance.now();
  const left = associations(a.signals),
    right = associations(b.signals);
  const baseline = summarize(a.rows, left),
    candidate = summarize(b.rows, right);
  const endpoints = buckets.map((g) => {
    const l = summarize(g.left, left),
      r = summarize(g.right, right);
    const count = r.count - l.count,
      median = delta(l.median, r.median),
      bytes = delta(l.bytes, r.bytes);
    const changes = ['count', 'bytes', 'median', 'p95', 'errors', 'errorRate'].map((key) => {
      const k = key as 'count' | 'bytes' | 'median' | 'p95' | 'errors' | 'errorRate';
      const incomplete =
        (k === 'errors' && (l.unknown || r.unknown)) ||
        ((k === 'median' || k === 'p95') && (l.samples !== l.count || r.samples !== r.count));
      return change(k, l[k], r[k], c.rules[k], incomplete ? 'Incomplete coverage' : '');
    });
    const status: Classification = g.ambiguous
      ? 'Inconclusive'
      : !l.count
        ? 'Newly introduced'
        : !r.count
          ? 'Removed'
          : changes.some((d) => d.classification === 'Regressed')
            ? 'Regressed'
            : changes.some((d) => d.classification === 'Improved')
              ? 'Improved'
              : changes.some((d) => d.classification === 'Inconclusive')
                ? 'Inconclusive'
                : 'Unchanged';
    return {
      name: g.name,
      type: g.type,
      method: g.method,
      domain: g.domain,
      level: g.level,
      ambiguous: g.ambiguous,
      confidence: g.ambiguous ? 'Low' : g.level === 'Exact observable' ? 'High' : 'Medium',
      left: l,
      right: r,
      count,
      median,
      bytes,
      status,
      changes,
      baselineIds: g.left.map((r) => r.id),
      candidateIds: g.right.map((r) => r.id),
    };
  });
  const resources = breakdown(a, b, 'resourceType'),
    domains = breakdown(a, b, 'hostname');
  const aggregated = performance.now();
  const warnings = quality(a, b);
  if (!baseline.count || !candidate.count)
    warnings.push('One recording is empty. Check capture boundaries before interpreting changes.');
  if (Math.min(baseline.samples, candidate.samples) < 20)
    warnings.push(
      'Fewer than 20 timed samples in at least one recording. Tail estimates are unstable.',
    );
  if (endpoints.some((e) => e.ambiguous))
    warnings.push('Redacted or missing fields make some groups ambiguous.');
  if (endpoints.some((e) => e.level !== 'Exact observable'))
    warnings.push('Endpoint groups can combine different queries or route instances.');
  if (
    endpoints.some(
      (e) => Math.min(e.left.samples, e.right.samples) < 20 && e.left.count && e.right.count,
    )
  )
    warnings.push('Groups with fewer than 20 timed requests have unstable tail percentiles.');
  for (const s of [baseline, candidate])
    if (s.missing || s.samples !== s.count || s.unknown)
      warnings.push(
        (s === baseline ? 'Baseline' : 'Candidate') +
          ' missing coverage · ' +
          s.missing +
          ' sizes, ' +
          (s.count - s.samples) +
          ' durations, ' +
          s.unknown +
          ' statuses.',
      );
  const metrics = compareMetrics(
    baseline,
    candidate,
    c,
    a.meta.engine !== b.meta.engine ||
      JSON.stringify(a.meta.config) !== JSON.stringify(b.meta.config),
  );
  const regressions = metrics
    .filter((d) => d.classification === 'Regressed')
    .map((d) => {
      const metric = d.metric as keyof Omit<Summary, 'findings'>;
      const contributors = endpoints
        .filter((e) => !e.ambiguous)
        .map((e) => ({
          name: e.method + ' ' + e.name,
          difference: delta(e.left[metric], e.right[metric]),
        }))
        .filter((e) => (e.difference ?? 0) > 0)
        .sort((x, y) => y.difference! - x.difference! || x.name.localeCompare(y.name))
        .slice(0, 5);
      const magnitude = d.difference! / Math.max(1, d.threshold!.absolute);
      return {
        ...d,
        id: a.meta.id + '/' + b.meta.id + '/' + metric,
        severity:
          metric === 'errors' || metric === 'errorRate' || magnitude >= 3 ? 'High' : 'Medium',
        magnitude,
        contributors,
        recommendation: recommendation(metric),
        limitations: 'Observed change only. Endpoint deltas are not additive for percentiles.',
      };
    })
    .sort(
      (x, y) =>
        x.severity.localeCompare(y.severity) ||
        y.magnitude - x.magnitude ||
        x.metric.localeCompare(y.metric),
    );
  const budgets = evaluate(b, c.profile, candidate);
  const result = {
    schema: 1,
    timestamp: Date.now(),
    baselineId: a.meta.id,
    candidateId: b.meta.id,
    baseline,
    candidate,
    metrics,
    endpoints,
    resources,
    domains,
    regressions,
    improvements: metrics.filter((d) => d.classification === 'Improved'),
    unchanged: metrics.filter((d) => d.classification === 'Unchanged'),
    inconclusive: metrics.filter((d) => d.classification === 'Inconclusive'),
    added: endpoints.filter((e) => e.status === 'Newly introduced').map((e) => e.name),
    removed: endpoints.filter((e) => e.status === 'Removed').map((e) => e.name),
    warnings,
    budgets,
    violations: budgets.filter((x) => x.status === 'Fail'),
  };
  const finish = performance.now();
  return {
    ...result,
    elapsed: finish - begin,
    timing: {
      matching: matched - begin,
      aggregation: aggregated - matched,
      regression: finish - aggregated,
    },
  };
}
export type Comparison = ReturnType<typeof compareSessions>;
export type Endpoint = Comparison['endpoints'][number];
