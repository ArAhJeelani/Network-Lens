import { it, expect } from 'vitest';
import { row } from './scenarios';
import { blank, type Profile } from '../src/comparison/types';
import { compareSessions as compare, quality } from '../src/comparison/engine';
import { change, options } from '../src/comparison/regression';
import { evaluate, example } from '../src/comparison/aggregation';
import { snapshot } from '../src/storage/serialization';
import { csv, csvCell, json, markdown } from '../src/reports/export';
import type { Row } from '../src/analysis/types';
function session(n = 1, patch: Partial<Row> = {}) {
  return snapshot(
    Array.from({ length: n }, (_, i) => row(i, patch)),
    { ...blank, name: 'Web' },
  );
}
const a = session();
it('identical observations', () => expect(compare(a, a).regressions).toEqual([]));
it('matches despite changed IDs', () => {
  const b = session();
  b.rows = [row(1000, { identity: 'other', id: 'different' })];
  expect(compare(a, b).endpoints).toHaveLength(1);
});
it.each([
  { method: 'POST' },
  { url: 'https://elsewhere.test/api/products' },
  { resourceType: 'document' },
])('splits %j', (patch) => {
  const c = compare(a, session(1, patch));
  expect(c.added).toHaveLength(1);
  expect(c.removed).toHaveLength(1);
});
it('groups repeated endpoints', () => {
  const e = compare(session(12), session(20)).endpoints[0]!;
  expect(e.count).toBe(8);
  expect(e.right.samples).toBe(20);
});
it('labels hidden queries', () =>
  expect(compare(a, session(1, { queryHidden: true })).endpoints[0]?.level).toBe('Endpoint'));
it('reports ambiguous redactions', () =>
  expect(
    compare(
      session(1, { url: 'https://shop.test/reset/a' }),
      session(1, { url: 'https://shop.test/reset/b' }),
    ).endpoints[0]?.ambiguous,
  ).toBe(true));
it('handles missing method', () =>
  expect(compare(session(1, { method: null }), a).endpoints[0]?.status).toBe('Inconclusive'));
it('uses explicit routes only', () => {
  const x = session(1, { url: 'https://a.test/user/12' }),
    y = session(1, { url: 'https://a.test/user/13' });
  expect(compare(x, y).endpoints).toHaveLength(2);
  expect(compare(x, y, { ...options, routes: ['GET /user/:id'] }).endpoints[0]?.level).toBe(
    'Route',
  );
});
it('limits fingerprint normalization to opted in static assets', () => {
  const x = session(1, { url: 'https://a.test/app.d118aa.js', resourceType: 'script' }),
    y = session(1, { url: 'https://a.test/app.d116bb.js', resourceType: 'script' });
  expect(compare(x, y).endpoints).toHaveLength(2);
  expect(compare(x, y, { ...options, fingerprints: true }).endpoints).toHaveLength(1);
});
it('handles no rows', () => expect(compare(session(0), session(0)).baseline.median).toBeNull());
it('handles zero baseline', () =>
  expect(change('errors', 0, 3, options.rules.errors)).toMatchObject({
    percent: null,
    difference: 3,
    classification: 'Regressed',
  }));
it('reports zero to zero unchanged', () =>
  expect(change('count', 0, 0).classification).toBe('Unchanged'));
it('missing baseline', () => expect(change('count', null, 3).classification).toBe('Inconclusive'));
it('uses baseline denominator', () => expect(change('count', 80, 100).percent).toBe(25));
it('measures HTTP rate', () =>
  expect(compare(a, snapshot([row(0), row(1, { status: 404 })], blank)).candidate.errorRate).toBe(
    50,
  ));
it('unknown status invalidates rate', () =>
  expect(compare(a, session(1, { status: null })).candidate.errorRate).toBeNull());
it('keeps partial bytes and suppresses change', () =>
  expect(
    compare(a, session(1, { transferSize: null })).metrics.find((x) => x.metric === 'bytes'),
  ).toMatchObject({ classification: 'Inconclusive', difference: null, percent: null }));
it('separates activity span from overlapping duration sum', () =>
  expect(compare(a, session(2)).candidate.span).toBe(140));
it('supports mixed improvements and regressions', () => {
  const c = compare(session(20), session(30, { duration: 40 }));
  expect(c.improvements.map((x) => x.metric)).toContain('median');
  expect(c.regressions.map((x) => x.metric)).toContain('count');
});
it('ranks deterministically', () => {
  const b = session(30, { status: 500, duration: 300 });
  expect(compare(a, b).regressions).toEqual(compare(a, b).regressions);
});
it('does not mutate input', () => {
  const before = structuredClone(a);
  compare(a, session(15));
  expect(a).toEqual(before);
});
it('compares recording lengths', () => {
  const x = session(),
    y = session();
  x.meta.duration = 100;
  y.meta.duration = 300;
  expect(quality(x, y).join(' ')).toContain('lengths');
});
it.each([
  'network',
  'cache',
  'scenario',
  'device',
  'environment',
  'engine',
  'browser',
  'origin',
] as const)('warns on %s mismatch', (k) => {
  const b = session();
  b.meta[k] = 'other';
  expect(quality(a, b).join(' ')).toContain(k);
});
it('warns on incompatible diagnostic settings', () => {
  const b = session();
  b.meta.config.slow = 402;
  expect(quality(a, b).join(' ')).toContain('configurations');
});
it('requires absolute tolerance', () =>
  expect(change('count', 1, 5, options.rules.count).classification).toBe('Unchanged'));
it('requires relative tolerance', () =>
  expect(change('count', 100, 114, options.rules.count).classification).toBe('Unchanged'));
it.each([
  ['count', 100, 115],
  ['median', 250, 300],
  ['p95', 500, 600],
  ['bytes', 500000, 600000],
  ['duplicates', 0, 3],
] as const)('inclusive threshold for %s', (k, x, y) =>
  expect(change(k, x, y, options.rules[k]).classification).toBe('Regressed'),
);
it('reports newly observed failures', () =>
  expect(compare(a, session(1, { status: 401 })).regressions.map((r) => r.metric)).toContain(
    'errors',
  ));
it('avoids small fluctuations', () =>
  expect(compare(a, session(1, { duration: 121 })).regressions).toHaveLength(0));
const profile: Profile = { id: '1', name: 'Mobile', enabled: true, limits: { count: 1 } };
it('passes within budget', () => expect(evaluate(session(0), profile)[0]?.status).toBe('Pass'));
it('passes exact limit', () => expect(evaluate(a, profile)[0]?.status).toBe('Pass'));
it('flags overages', () =>
  expect(evaluate(session(2), profile)[0]).toMatchObject({
    used: 200,
    difference: 1,
    status: 'Fail',
  }));
it('skips disabled profiles', () =>
  expect(evaluate(a, { ...profile, enabled: false })).toEqual([]));
it('missing budget data is inconclusive', () =>
  expect(
    evaluate(session(1, { transferSize: null }), { ...profile, limits: { bytes: 500 } })[0]?.status,
  ).toBe('Insufficient data'));
it('zero limit has no percentage', () =>
  expect(evaluate(a, { ...profile, limits: { errors: 0 } })[0]?.used).toBeNull());
it('applies all example budgets', () =>
  expect(
    compare(a, a, { ...options, profile: { ...profile, limits: example } }).budgets,
  ).toHaveLength(8));
it('unknown diagnostics never pass', () =>
  expect(evaluate(a, { ...profile, limits: { duplicates: 1 } })[0]?.status).toBe(
    'Insufficient data',
  ));
it('classifies script transfers', () =>
  expect(
    evaluate(session(2, { resourceType: 'script' }), {
      ...profile,
      limits: { scriptBytes: 20000 },
    })[0]?.value,
  ).toBe(28000));
it('exports versioned JSON', () =>
  expect(JSON.parse(json(compare(a, a), a.meta, a.meta)).schema).toBe(1));
it('CSV escapes commas and quotes', () => expect(csvCell('a,"b"')).toBe('"a,""b"""'));
it.each(['=SUM(A1)', ' +1', '-3', '@foo', '\t=5'])('prevents formula %s', (v) =>
  expect(csvCell(v).charCodeAt(1)).toBe(39),
);
it('missing CSV values use NA', () =>
  expect(csv(compare(a, session(1, { duration: null })))).toContain('"NA"'));
it('Markdown contains caveats', () =>
  expect(markdown(compare(a, a), a.meta, a.meta)).toContain('## Limitations'));
it('exports omit credentials, queries and session IDs', () => {
  const b = session(1, { url: 'https://u:private@shop.test/hello/a%40b.test?x=private#private' });
  const c = compare(a, b);
  for (const data of [json(c, a.meta, b.meta), markdown(c, a.meta, b.meta), csv(c)]) {
    expect(data).not.toContain('private');
    expect(data).not.toContain('a%40b');
    expect(data).not.toContain(a.meta.id);
  }
});
