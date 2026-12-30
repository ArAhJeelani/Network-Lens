import { expect, it, vi, afterEach } from 'vitest';
import { Capture } from '../src/core/capture';
import { normalize, sanitize } from '../src/core/normalize';
import type { Entry } from '../src/core/types';
import { add, average, compare, duration, isError, matches, size, summary } from '../src/core/view';
import { fixture, dataset } from './fixtures';
const a = normalize(fixture())!,
  b = normalize(fixture(1))!;
it('preserves host, port and pathname only', () =>
  expect(sanitize('https://u:p@a.test:8443/x?q=1#y')).toEqual({
    url: 'https://a.test:8443/x',
    hostname: 'a.test',
    pathname: '/x',
  }));
it.each(['invalid', 'data:text/plain,secret', 'file:///secret', 'javascript:alert(1)'])(
  'rejects %s',
  (url) => expect(sanitize(url)).toBeNull(),
);
it('drops sensitive fields', () => {
  const e = fixture();
  const raw = {
    ...e,
    request: {
      ...e.request,
      headers: [{ name: 'Authorization', value: 'secret' }],
      postData: { text: 'secret' },
    },
    response: {
      ...e.response,
      cookies: ['secret'],
      content: { mimeType: 'text/plain', text: 'secret' },
    },
  };
  expect(JSON.stringify(normalize(raw))).not.toContain('secret');
});
it('normalizes HAR units and types', () =>
  expect(a).toMatchObject({
    startedAt: 1700000000000,
    method: 'GET',
    duration: 10,
    status: 404,
    mimeType: 'text/plain',
    resourceType: 'fetch',
    bodySize: 80,
    transferSize: 100,
    timings: { dns: null, ssl: 2, wait: 0, receive: 4 },
  }));
it('generates unique IDs even for identical entries', () =>
  expect(normalize(fixture())?.id).not.toBe(a.id));
it('handles sparse entries', () =>
  expect(normalize({ request: fixture().request })).toMatchObject({
    startedAt: null,
    status: null,
    bodySize: null,
    transferSize: null,
    duration: null,
    mimeType: null,
    resourceType: null,
  }));
it('rejects invalid measurements', () =>
  expect(
    normalize({
      ...fixture(),
      startedDateTime: 'oops',
      time: -1,
      timings: { wait: NaN, dns: Infinity },
      response: { status: 0, bodySize: -1, _transferSize: 0 },
    }),
  ).toMatchObject({
    startedAt: null,
    duration: null,
    timings: { wait: null, dns: null },
    status: null,
    bodySize: null,
    transferSize: 0,
  }));
it('formats bytes', () =>
  expect([null, 0, 1536, 1048576].map(size)).toEqual(['—', '0 B', '1.5 KiB', '1 MiB']));
it('formats durations', () =>
  expect([null, 0, 0.001, 12.34, 1500].map(duration)).toEqual([
    '—',
    '0 ms',
    '<0.01 ms',
    '12.34 ms',
    '1.5 s',
  ]));
it('classifies HTTP errors', () =>
  expect([null, 0, 399, 400, 499, 500, 599, 600].map(isError)).toEqual([
    false,
    false,
    false,
    true,
    true,
    true,
    true,
    false,
  ]));
it('combines filters', () => {
  expect(matches(a, 'EXAMPLE', 'GET', '4xx')).toBe(true);
  expect(matches(a, 'secret', '', '')).toBe(false);
  expect(matches(a, '', 'POST', '')).toBe(false);
  expect(matches(a, '', '', '2xx')).toBe(false);
});
it.each(['status', 'duration', 'transferSize'] as const)('orders %s with unknown last', (key) => {
  const missing = { ...a, [key]: null };
  for (const desc of [true, false]) {
    const sorted = [missing, b, a].sort((x, y) => compare(x, y, { key, desc }));
    expect(sorted[2]).toBe(missing);
    expect(sorted[0]).toBe((key === 'status') === desc ? a : b);
  }
});
it('averages only known durations and counts incomplete transfers', () => {
  const s = summary();
  expect(average(s)).toBeNull();
  for (const r of [a, b, { ...b, duration: null, transferSize: null }]) add(s, r);
  expect(s).toMatchObject({ count: 3, errors: 1, bytes: 201, missing: 1 });
  expect(average(s)).toBe(10.5);
});
it('generates independent benchmark rows', () =>
  expect(new Set(dataset(10000).map((r) => r.id)).size).toBe(10000));
afterEach(() => {
  vi.useRealTimers();
});
function setup() {
  vi.useFakeTimers();
  vi.setSystemTime(1700000000000);
  const detach = vi.fn(),
    notify = vi.fn();
  const listen = vi.fn<(receive: (e: Entry) => void) => typeof detach>(() => detach);
  const engine = new Capture(listen, notify);
  engine.start();
  const emit = listen.mock.calls[0]![0];
  return { engine, emit, listen, detach, notify };
}
it('registers once and detaches once', () => {
  const { engine, listen, detach } = setup();
  engine.start();
  engine.stop();
  engine.stop();
  expect(listen).toHaveBeenCalledTimes(1);
  expect(detach).toHaveBeenCalledTimes(1);
});
it('ignores late events including stale callbacks after resume', () => {
  const { engine, emit, listen } = setup();
  emit(fixture());
  engine.stop();
  emit(fixture());
  expect(engine.requests).toHaveLength(1);
  engine.start();
  emit(fixture());
  listen.mock.calls[1]![0](fixture(1));
  expect(engine.requests).toHaveLength(2);
});
it('filters earlier starts and accepts missing timestamps', () => {
  const { engine, emit } = setup();
  emit(fixture(-1));
  emit({ request: fixture().request });
  expect(engine.requests.map((r) => r.startedAt)).toEqual([null]);
});
it('resets totals and excludes pending requests on clear', () => {
  const { engine, emit } = setup();
  emit(fixture());
  vi.advanceTimersByTime(10);
  engine.clear();
  emit(fixture());
  expect(engine.totals).toEqual(summary());
  expect(engine.requests).toHaveLength(0);
  expect(engine.recording).toBe(true);
});
it('batches notifications and flushes on stop', () => {
  const { engine, emit, notify } = setup();
  emit(fixture());
  emit(fixture(1));
  expect(notify).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(80);
  expect(notify).toHaveBeenCalledTimes(2);
  emit(fixture(90));
  engine.stop();
  vi.runAllTimers();
  expect(notify).toHaveBeenCalledTimes(3);
});
