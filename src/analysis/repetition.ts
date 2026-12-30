import { endpoint, group, finding, type Detector, type Row } from './types';
import type { Config } from './config';
type Timed = Row & { startedAt: number };
function groups(rows: readonly Row[], exact: boolean) {
  return group(
    rows.filter(
      (r): r is Timed =>
        r.startedAt !== null &&
        (!exact ||
          ((r.method === 'GET' || r.method === 'HEAD') &&
            !!(r.identity || r.repeatClass) &&
            !!r.navigation &&
            r.status === 200 &&
            !r.cached &&
            r.transferSize !== 0)),
    ),
    (r) =>
      JSON.stringify([
        r.navigation,
        endpoint(r),
        ...(exact ? [r.identity ?? r.repeatClass, r.mimeType, r.resourceType] : []),
      ]),
  );
}
function polling(list: Timed[], config: Config) {
  if (list.length < config.minPollingSamples) return false;
  const gap = span(list) / (list.length - 1);
  return (
    gap >= config.minPollingGapMs &&
    list.every(
      (r, i) =>
        !i || Math.abs(r.startedAt - list[i - 1]!.startedAt - gap) <= gap * config.pollingTolerance,
    )
  );
}
const span = (list: Timed[]) => list.at(-1)!.startedAt - list[0]!.startedAt;
export const duplicates: Detector = (rows, c) => {
  const out = [];
  for (const list of groups(rows, true).values()) {
    if (polling(list, c)) continue;
    for (let i = 0; i < list.length;) {
      let end = i + 1;
      while (end < list.length && list[end]!.startedAt - list[i]!.startedAt <= c.duplicateMs) end++;
      const batch = list.slice(i, end);
      i = end;
      if (batch.length < 2 || polling(batch, c)) continue;
      const repeat = batch.slice(1);
      const estimate = batch.every((r) => r.transferSize !== null)
        ? repeat.reduce((sum, r) => sum + r.transferSize!, 0)
        : null;
      out.push(
        finding(
          batch,
          {
            category: 'Duplicate',
            title: 'Potential duplicate · ' + endpoint(batch[0]!),
            severity: 'Medium',
            confidence: 'Medium',
            explanation:
              'Matching successful requests may still differ by server state or headers. Only repeats are candidates.',
            recommendation: 'Check repeated renders, fetch deduplication and client caching.',
            rule: 'Matching 200 GET or HEAD within ' + c.duplicateMs + ' ms',
            measured: { repeats: repeat.length, spanMs: span(batch) },
          },
          estimate,
        ),
      );
    }
  }
  return out;
};
export const excessive: Detector = (rows, c) => {
  const out = [];
  for (const list of groups(rows, false).values()) {
    const left = c.windows.map(() => 0);
    const ranges: { start: number; end: number; rule: string }[] = [];
    for (let i = 0; i < list.length; i++) {
      for (const [j, w] of c.windows.entries()) {
        let l = left[j]!;
        while (l < i && list[i]!.startedAt - list[l]!.startedAt > w.ms) l++;
        left[j] = l;
        if (i - l + 1 < w.count) continue;
        while (ranges.length && ranges.at(-1)!.end >= l) l = Math.min(l, ranges.pop()!.start);
        ranges.push({ start: l, end: i, rule: w.count + ' requests in ' + w.ms + ' ms' });
      }
    }
    for (const { start, end, rule } of ranges) {
      const batch = list.slice(start, end + 1),
        regular = polling(batch, c);
      const errors = batch.filter((r) => (r.status ?? 0) >= 400 || r.networkFailure).length;
      out.push(
        finding(batch, {
          category: 'Frequency',
          title:
            (regular ? 'Possible polling' : errors > 1 ? 'Possible retry loop' : 'Request burst') +
            ' · ' +
            endpoint(batch[0]!),
          severity: regular ? 'Informational' : errors > 1 ? 'High' : 'Low',
          confidence: regular ? 'Medium' : 'Low',
          explanation: regular
            ? 'Regular spacing may be intentional.'
            : 'This endpoint crossed a frequency threshold. Query variants are counted together.',
          recommendation: regular
            ? 'Confirm the interval and pause polling when hidden.'
            : 'Check retry backoff, pagination and repeated component fetches.',
          measured: { spanMs: span(batch), errors },
          rule,
        }),
      );
    }
  }
  return out;
};
