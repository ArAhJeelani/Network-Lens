import { it, expect, vi, afterEach } from 'vitest';
import {
  Timeline,
  accepts,
  empty,
  fit,
  geometry,
  hit,
  interval,
  lookup,
  pan,
  place,
  virtual,
  zoom,
} from '../src/waterfall/timeline';
import { segments } from '../src/waterfall/renderer';
import { normalize } from '../src/core/normalize';
import { analyze } from '../src/analysis/engine';
import { runAnalysis } from '../src/performance/run';
import { row, sites } from './scenarios';
it('retains available submillisecond starts', () =>
  expect(
    normalize({
      request: { url: 'https://test.example' },
      startedDateTime: '1970-01-01T00:00:00.012750Z',
    })?.startedAt,
  ).toBe(12.75));
const view = fit(100);
it('positions relative to session', () => expect(geometry(row(2), 10, view, 200)?.x).toBe(60));
it('subtracts viewport offset', () =>
  expect(geometry(row(2), 0, { start: 30, span: 10 }, 100)?.x).toBe(100));
it('preserves fractions', () =>
  expect(geometry(row(1, { duration: 0.125 }), 0, view, 200)?.width).toBe(0.25));
it('preserves zero', () => expect(geometry(row(1, { duration: 0 }), 0, view, 200)?.width).toBe(0));
it('does not scale unavailable duration', () =>
  expect(geometry(row(1, { duration: null }), 0, view, 200)?.width).toBeNull());
it('has no geometry for absent start', () =>
  expect(geometry(row(1, { startedAt: null }), 0, view, 200)).toBeNull());
it('represents overlap', () =>
  expect(geometry(row(1), 0, view, 100)!.x).toBeLessThan(geometry(row(0), 0, view, 100)!.width!));
it('stable simultaneous starts', () => {
  const t = new Timeline();
  t.update([row(3), row(1, { startedAt: 60 })]);
  expect(t.rows.map((r) => r.id)).toEqual(['3', '1']);
});
it('orders earlier completions and leaves input intact', () => {
  const t = new Timeline(),
    input = [row(3), row(0)];
  t.update(input);
  input.push(row(1), row(2));
  t.update(input);
  t.update(input);
  expect(t.rows.map((r) => r.id)).toEqual(['0', '1', '2', '3']);
  expect(input[0]!.id).toBe('3');
});
it('handles gaps', () => {
  const t = new Timeline();
  t.update([row(0), row(1, { startedAt: 1e12 })]);
  expect(t.span).toBe(1e12 + 120);
});
it('orders missing starts last', () => {
  const t = new Timeline();
  t.update([row(0, { startedAt: null }), row(1)]);
  expect(t.rows[1]?.id).toBe('0');
  expect(t.origin).toBe(20);
});
it('has safe empty range', () => expect(new Timeline().span).toBe(1));
const complete = { blocked: 2, dns: 3, connect: 10, ssl: 6, send: 1, wait: 30, receive: 4 };
const parts = segments(row(1, { duration: 50, timings: complete }));
it('breaks down all phases', () =>
  expect(parts.map((p) => p.phase)).toEqual([
    'blocked',
    'dns',
    'connect',
    'ssl',
    'send',
    'wait',
    'receive',
  ]));
it('splits TLS from connect', () => expect(parts[2]?.length).toBe(4));
it('does not double count TLS', () => expect(parts.reduce((s, p) => s + p.length, 0)).toBe(50));
it('does not invent TLS outside connect', () =>
  expect(
    segments(row(1, { timings: { ...complete, ssl: 80 } })).some((p) => p.phase === 'ssl'),
  ).toBe(false));
it('normalizes negative HAR phases', () =>
  expect(
    normalize({ request: { url: 'https://test.example' }, timings: { ssl: -1 } })?.timings.ssl,
  ).toBeNull());
it('reserves unknown middle', () =>
  expect(segments(row(0)).find((p) => p.phase === 'unknown')?.length).toBe(15));
it('anchors receive from end', () => expect(segments(row(0)).at(-1)?.start).toBe(95));
it('falls back if phases exceed total', () =>
  expect(segments(row(0, { duration: 10 }))).toEqual([{ phase: 'unknown', start: 0, length: 10 }]));
it('no bar with unknown total', () => expect(segments(row(0, { duration: null }))).toEqual([]));
it('zero total has no phases', () => expect(segments(row(0, { duration: 0 }))).toEqual([]));
it('zooms in around cursor', () =>
  expect(zoom(view, 2, 0.25, 100)).toEqual({ start: 12.5, span: 50 }));
it('zooms out to bounds', () =>
  expect(zoom({ start: 12.5, span: 50 }, 0.25, 0.25, 100)).toEqual(view));
it('limits magnification', () => expect(zoom(view, 1e10, 0.5, 100).span).toBe(0.1));
it.each([0, -1, NaN, Infinity])('ignores invalid zoom %s', (f) =>
  expect(zoom(view, f, 0.5, 100)).toBe(view),
);
it('pans in milliseconds', () => expect(pan(view, 50, 200).start).toBe(50));
it('clamps left', () => expect(pan(view, -50, 200).start).toBe(0));
it('clamps right', () => expect(pan(view, 300, 200).start).toBe(100));
it('fits singleton', () => expect(fit(0)).toEqual({ start: 0, span: 1 }));
it('rounds ruler interval up', () => expect(interval(231)).toBe(250));
it('supports fine ticks', () => expect(interval(0.04)).toBeCloseTo(0.05));
it('empty list', () =>
  expect(virtual(0, 0, 280)).toMatchObject({ first: 0, last: -1, visible: 0, total: 0 }));
it('first page', () =>
  expect(virtual(100, 0, 280)).toMatchObject({ from: 0, first: 0, last: 9, to: 15 }));
it('includes partial rows', () => expect(virtual(100, 1, 280).visible).toBe(11));
it('overscans both sides', () =>
  expect(virtual(100, 560, 280, 3)).toMatchObject({ from: 17, to: 33 }));
it('clamps after filtering', () => expect(virtual(4, 10000, 280).top).toBe(0));
it('last page', () =>
  expect(virtual(50000, 1e8, 280)).toMatchObject({
    last: 49999,
    to: 50000,
    total: 1400000,
    visible: 10,
  }));
it('bounds DOM size', () =>
  expect(virtual(50000, 28000, 280).to - virtual(50000, 28000, 280).from).toBe(20));
it('hits short markers', () => expect(hit(11, { x: 10, width: 0 })).toBe(true));
it('misses off bar', () => expect(hit(15, { x: 10, width: 2 })).toBe(false));
it('no hit without start', () => expect(hit(1, null)).toBe(false));
it('keeps tooltip inside', () => expect(place(395, 320, 400)).toBe(76));
it('clamps tooltip on small screens', () => expect(place(4, 320, 200)).toBe(0));
const issues = lookup(analyze([row(0, { status: 500, duration: 3000 })]).findings);
it('indexes multiple categories', () => expect(issues.get('0')).toHaveLength(2));
it('leaves later requests unmarked', () => expect(issues.has('1')).toBe(false));
it('accepts combined filters', () =>
  expect(
    accepts(
      row(0),
      {
        ...empty,
        query: 'products',
        domain: 'shop',
        method: 'GET',
        status: '2xx',
        ms: '100',
        bytes: '1000',
        type: 'fetch',
      },
      undefined,
    ),
  ).toBe(true));
it('excludes unknown duration', () =>
  expect(accepts(row(0, { duration: null }), { ...empty, ms: '1' }, undefined)).toBe(false));
it('excludes unknown transfer', () =>
  expect(accepts(row(0, { transferSize: null }), { ...empty, bytes: '1' }, undefined)).toBe(false));
it('filters unindexed requests', () =>
  expect(accepts(row(1), { ...empty, only: true }, undefined)).toBe(false));
it('matches category', () =>
  expect(accepts(row(0), { ...empty, category: 'HTTP' }, issues.get('0'))).toBe(true));
it('rejects other category', () =>
  expect(accepts(row(0), { ...empty, category: 'Size' }, issues.get('0'))).toBe(false));
it('clears index', () => expect(lookup([]).size).toBe(0));
afterEach(() => vi.unstubAllGlobals());
it('small analysis needs no worker', async () =>
  expect((await runAnalysis(sites.healthy, new AbortController().signal)).total).toBe(2));
it('rejects stale snapshots', () => expect(() => runAnalysis([], AbortSignal.abort())).toThrow());
it('aborts a pending job and terminates', async () => {
  const terminate = vi.fn();
  vi.stubGlobal(
    'Worker',
    class {
      postMessage() {}
      terminate = terminate;
    },
  );
  const c = new AbortController();
  const p = runAnalysis(Array(5000).fill(row(0)), c.signal);
  c.abort();
  await expect(p).rejects.toThrow();
  expect(terminate).toHaveBeenCalledOnce();
});
