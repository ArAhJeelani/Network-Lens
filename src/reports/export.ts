import type { Comparison } from '../comparison/engine';
import type { Meta } from '../comparison/types';
import { redact, textSafe } from '../storage/serialization';
export function safeEndpoint(value: string) {
  try {
    const u = new URL(value);
    if (!['https:', 'http:'].includes(u.protocol)) return '[unavailable]';
    return u.origin + redact(u.pathname, true);
  } catch {
    return '[unavailable]';
  }
}
export function csvCell(v: unknown) {
  const raw = String(v ?? 'NA');
  const safe =
    typeof v === 'string' && /^[\s\u0000-\u001f]*[=+@-]|^[\t\r\n]/.test(raw) ? "'" + raw : raw;
  return '"' + safe.replaceAll('"', '""') + '"';
}
export function csv(c: Comparison) {
  return [
    [
      'endpoint',
      'method',
      'resource',
      'baseline_count',
      'candidate_count',
      'delta_count',
      'baseline_median_ms',
      'candidate_median_ms',
      'delta_ms',
      'delta_bytes',
      'baseline_errors',
      'candidate_errors',
      'status',
      'confidence',
    ],
    ...c.endpoints.map((e) => [
      safeEndpoint(e.name),
      e.method,
      e.type,
      e.left.count,
      e.right.count,
      e.count,
      e.left.median,
      e.right.median,
      e.median,
      e.bytes,
      e.left.errors,
      e.right.errors,
      e.status,
      e.confidence,
    ]),
  ]
    .map((row) => row.map(csvCell).join(','))
    .join('\r\n');
}
function conditions(m: Meta) {
  return Object.fromEntries(
    (
      [
        'name',
        'version',
        'scenario',
        'environment',
        'network',
        'device',
        'cache',
        'browser',
      ] as const
    ).map((k) => [k, textSafe(m[k])]),
  );
}
function clean(c: Comparison) {
  const endpoints = c.endpoints.map((e) => ({
    name: safeEndpoint(e.name),
    method: e.method,
    type: e.type,
    level: e.level,
    status: e.status,
    confidence: e.confidence,
    left: e.left,
    right: e.right,
    changes: e.changes,
    count: e.count,
    bytes: e.bytes,
    median: e.median,
  }));
  const regressions = c.regressions.map((r, i) => ({
    ...r,
    id: 'R' + (i + 1),
    contributors: r.contributors.map((x) => ({
      ...x,
      name: safeEndpoint(x.name.slice(x.name.indexOf(' ') + 1)),
    })),
  }));
  return {
    schema: 1,
    timestamp: c.timestamp,
    baseline: c.baseline,
    candidate: c.candidate,
    metrics: c.metrics,
    resources: c.resources,
    endpoints,
    regressions,
    budgets: c.budgets.map((b) => ({ ...b, profile: textSafe(b.profile) })),
    warnings: c.warnings,
  };
}
export function json(c: Comparison, a: Meta, b: Meta) {
  return JSON.stringify({ ...clean(c), sessions: [conditions(a), conditions(b)] }, null, 2);
}
const escape = (value: unknown) =>
  String(value ?? 'NA')
    .replace(/[\r\n]/g, ' ')
    .replace(/[|<>\[\]_*\x60\\]/g, (x) => '&#' + x.charCodeAt(0) + ';');
export function markdown(c: Comparison, a: Meta, b: Meta) {
  const lines = ['# Network Lens comparison', ''];
  for (const m of [a, b])
    lines.push(
      '## ' + (m === a ? 'Baseline' : 'Candidate') + ' — ' + escape(textSafe(m.name)),
      Object.entries(conditions(m))
        .filter(([, v]) => v)
        .map(([k, v]) => k + ' = ' + escape(v))
        .join(' · '),
      '',
    );
  lines.push(
    '## Measurements',
    'Durations in ms, transfers in bytes, error rates in percent.',
    '| Metric | Before | After | Change | Change % | Assessment | Evidence |',
    '|---|---:|---:|---:|---:|---|---|',
  );
  for (const m of c.metrics)
    lines.push(
      '|' +
        [
          m.metric,
          m.baseline,
          m.candidate,
          m.difference,
          m.percent?.toFixed(2),
          m.classification,
          m.evidence,
        ]
          .map(escape)
          .join('|') +
        '|',
    );
  lines.push('', '## Potential regressions');
  for (const r of clean(c).regressions)
    lines.push(
      '- ' +
        r.metric +
        ' +' +
        r.difference +
        ' · ' +
        r.recommendation +
        ' ' +
        r.contributors.map((x) => escape(x.name)).join(', '),
    );
  lines.push(
    '',
    '## Improvements',
    ...c.improvements.map((m) => '- ' + m.metric + ' ' + m.difference),
    '',
    '## Changed endpoints',
  );
  for (const e of c.endpoints.filter((e) => e.status !== 'Unchanged').slice(0, 25))
    lines.push(
      '- ' +
        e.method +
        ' ' +
        escape(safeEndpoint(e.name)) +
        ' · ' +
        e.status +
        ' · count ' +
        e.count +
        ' · median ms ' +
        (e.median ?? 'NA') +
        ' · bytes ' +
        (e.bytes ?? 'NA'),
    );
  lines.push(
    '',
    '## Budget exceptions',
    ...c.budgets
      .filter((b) => b.status !== 'Pass')
      .map((b) => '- ' + b.metric + ' ' + b.status + ' · ' + (b.value ?? 'NA') + ' / ' + b.limit),
    '',
    '## Limitations',
    ...c.warnings.map((w) => '- ' + w),
  );
  return lines.join('\n');
}
