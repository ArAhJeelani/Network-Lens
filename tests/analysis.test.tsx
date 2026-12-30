import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Diagnostics } from '../src/panel/Diagnostics';
import { analyze } from '../src/analysis/engine';
import { defaults } from '../src/analysis/config';
import { percentile } from '../src/analysis/statistics';
import { Capture } from '../src/core/capture';
import type { Entry } from '../src/core/types';
import type { Row } from '../src/analysis/types';
import { sites, row } from './scenarios';
const category = (rows: Row[], name: string) => analyze(rows).byCategory.get(name) ?? [];
const dup = (patch: Partial<Row>) => category([row(0), row(1, patch)], 'Duplicate');
it('counts repeats only', () =>
  expect(dup({})[0]).toMatchObject({ count: 2, avoidableBytes: 14000 }));
it('does not estimate incomplete transfers', () =>
  expect(dup({ transferSize: null })[0]?.avoidableBytes).toBeNull());
it.each([
  { method: 'HEAD' },
  { identity: 'second' },
  { identity: '' },
  { navigation: 'next' },
  { startedAt: null },
  { startedAt: 5001 },
  { cached: true },
  { status: 304 },
  { status: 500 },
  { transferSize: 0 },
  { url: 'https://other.test/api/products' },
])('separates or skips %j', (patch) => expect(dup(patch)).toHaveLength(0));
it.each(['POST', 'PUT', 'PATCH', 'DELETE'])('excludes %s', (method) =>
  expect(category([row(0, { method }), row(1, { method })], 'Duplicate')).toHaveLength(0),
);
it('includes HEAD at window boundary', () =>
  expect(
    category(
      [row(0, { method: 'HEAD' }), row(1, { method: 'HEAD', startedAt: 5000 })],
      'Duplicate',
    ),
  ).toHaveLength(1));
it('protects query identity and rotates keys', async () => {
  let emit!: (entry: Entry) => void;
  const engine = new Capture(
    (fn) => {
      emit = fn;
      return () => {};
    },
    () => {},
  );
  engine.start();
  const send = (q: string) =>
    emit({
      navigation: 'page',
      request: { method: 'GET', url: 'https://site.test/api?q=' + q },
      response: { status: 200 },
    });
  send('private');
  send('private');
  send('different');
  const rows = await engine.snapshot();
  expect(rows[0]?.identity).toBeTruthy();
  expect(rows[0]?.identity).toBe(rows[1]?.identity);
  expect(rows[0]?.identity).not.toBe(rows[2]?.identity);
  expect(JSON.stringify(rows)).not.toContain('private');
  engine.clear();
  send('private');
  expect((await engine.snapshot())[0]?.identity).not.toBe(rows[0]?.identity);
  engine.stop();
});
it('handles empty percentiles', () => expect(percentile([], 0.95)).toBeNull());
it('handles one value', () => expect(percentile([3], 0.99)).toBe(3));
it('interpolates even samples', () => expect(percentile([1, 2, 4, 8], 0.5)).toBe(3));
it('selects odd median', () => expect(percentile([1, 2, 3], 0.5)).toBe(2));
it('interpolates tail', () => expect(percentile([0, 100], 0.95)).toBe(95));
it('excludes missing durations', () =>
  expect(analyze([row(0, { duration: null })]).stats.mean).toBeNull());
it.each([
  [499, 0],
  [500, 1],
  [1000, 1],
  [3000, 1],
] as const)('latency boundary %i', (duration, n) =>
  expect(category([row(0, { duration })], 'Latency')).toHaveLength(n),
);
it('excludes streaming', () =>
  expect(
    category([row(1, { duration: 9999, mimeType: 'text/event-stream' })], 'Latency'),
  ).toHaveLength(0));
const samples = (n: number, spread: number) => [
  ...Array.from({ length: n }, (_, i) => row(i, { duration: 10 + i * spread })),
  row(n, { duration: 400 }),
];
it('flags an endpoint outlier', () => expect(category(samples(11, 1), 'Latency')).toHaveLength(1));
it('rejects small cohorts', () => expect(category(samples(10, 1), 'Latency')).toHaveLength(0));
it('avoids a zero IQR claim', () => expect(category(samples(20, 0), 'Latency')).toHaveLength(0));
it.each([
  ['application/javascript', 250000],
  ['text/css', 100000],
  ['image/png', 500000],
  ['font/woff', 150000],
  ['application/json', 500000],
  ['text/html', 200000],
  ['audio/wav', 1000000],
] as const)('size boundary %s', (mimeType, n) => {
  const check = (transferSize: number) =>
    category([row(0, { resourceType: null, mimeType, transferSize })], 'Size');
  expect(check(n - 1)).toHaveLength(0);
  expect(check(n)).toHaveLength(1);
});
it('does not infer decoded size from body', () =>
  expect(
    category([row(0, { bodySize: 9999999, transferSize: null, decodedSize: null })], 'Size'),
  ).toHaveLength(0));
it('reports cached decoded size separately', () =>
  expect(
    category([row(0, { decodedSize: 550000, cached: true, transferSize: 0 })], 'Size')[0]?.rule,
  ).toContain('Decoded'));
const burst = (n: number, step: number) =>
  Array.from({ length: n }, (_, i) => row(i, { startedAt: i * step }));
it('includes exact frequency boundary', () =>
  expect(category(burst(5, 500), 'Frequency')).toHaveLength(1));
it('excludes outside window', () => expect(category(burst(5, 501), 'Frequency')).toHaveLength(0));
it('merges large overlapping windows', () =>
  expect(category(burst(2000, 1), 'Frequency').map((f) => f.count)).toEqual([2000]));
it('labels polling', () =>
  expect(category(sites.polling, 'Frequency')[0]?.title).toContain('polling'));
it('suppresses regular duplicates', () =>
  expect(category(sites.polling, 'Duplicate')).toHaveLength(0));
it('separates endpoints', () =>
  expect(
    category([...burst(4, 10), row(5, { url: 'https://other.test/' })], 'Frequency'),
  ).toHaveLength(0));
it('orders timestamps before scanning', () =>
  expect(category(burst(5, 600).reverse(), 'Frequency')).toHaveLength(0));
it.each([400, 401, 403, 404, 408, 409, 429, 500, 502, 503, 504, 418, 599])(
  'groups HTTP %i',
  (status) =>
    expect(category([row(0, { status }), row(1, { status })], 'HTTP').map((f) => f.count)).toEqual([
      2,
    ]),
);
it('separates unavailable and network failures', () =>
  expect(
    analyze([
      row(0, { status: null }),
      row(1, { status: null, networkFailure: true }),
      row(2, { status: 302 }),
    ]).stats,
  ).toMatchObject({ unknown: 1, failed: 1, redirects: 1 }));
it('ignores redirects', () => expect(analyze([row(0, { status: 307 })]).findings).toEqual([]));
it('analyzes empty sessions', () =>
  expect(analyze([])).toMatchObject({ total: 0, totalFindings: 0 }));
it('finds multiple categories', () =>
  expect(analyze(sites.mixed).byCategory.size).toBeGreaterThanOrEqual(4));
it('prioritizes deterministically without mutation', () => {
  const input = Object.freeze([...sites.errors].reverse().map((r) => Object.freeze(r)));
  const a = analyze(input);
  expect(a.findings[0]?.severity).toBe('High');
  expect(a.findings).toEqual(analyze(input).findings);
});
it('counts transfer once across overlapping findings', () => {
  const a = analyze(burst(10, 1));
  expect(a.stats.bytes).toBe(140000);
  expect(a.stats.byType[0]?.bytes).toBe(140000);
  expect(a.findings.filter((f) => f.avoidableBytes !== null)).toHaveLength(1);
});
it('supports custom thresholds', () =>
  expect(
    analyze(sites.slow, { ...defaults, moderate: 4000, slow: 5000, verySlow: 6000 }).totalFindings,
  ).toBe(0));
function html(rows: Row[], count = rows.length) {
  return renderToStaticMarkup(
    <Diagnostics state="" report={analyze(rows)} count={count} view={() => {}} />,
  );
}
it('renders healthy session', () => expect(html(sites.healthy)).toContain('No issues detected'));
it('renders affected action', () => expect(html(sites.images)).toContain('View affected requests'));
it('marks stale reports', () => expect(html(sites.repeated, 5)).toContain('Outdated'));
