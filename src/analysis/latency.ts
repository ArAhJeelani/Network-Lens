import { endpoint, group, finding, type Detector } from './types';
import { durations, percentile } from './statistics';
export const slow: Detector = (rows, c) => {
  const out = [];
  const candidates = rows.filter(
    (r) =>
      r.duration !== null &&
      !/event-stream|websocket|eventsource|x-mixed-replace/i.test(
        r.mimeType + ' ' + r.resourceType,
      ),
  );
  for (const list of group(candidates, (r) => endpoint(r) + ' ' + r.resourceType).values()) {
    const times = durations(list);
    const q3 = percentile(times, 0.75)!,
      spread = q3 - percentile(times, 0.25)!;
    const fence = times.length >= c.minSamples && spread > 0 ? q3 + c.iqrFactor * spread : null;
    for (const r of list) {
      const ms = r.duration!,
        unusual = fence !== null && ms > fence;
      if (ms < c.moderate && !unusual) continue;
      const label =
        ms >= c.verySlow
          ? 'Very slow'
          : ms >= c.slow
            ? 'Slow'
            : ms >= c.moderate
              ? 'Moderate latency'
              : 'Latency outlier';
      const { dns, connect, wait, receive } = r.timings;
      out.push(
        finding([r], {
          category: 'Latency',
          title: label + ' · ' + endpoint(r),
          severity: ms >= c.verySlow ? 'High' : ms >= c.slow ? 'Medium' : 'Low',
          confidence: ms >= c.moderate ? 'High' : 'Medium',
          measured: {
            durationMs: ms,
            dnsMs: dns,
            connectionMs: connect,
            waitingMs: wait,
            downloadMs: receive,
            samples: times.length,
            fenceMs: fence,
          },
          rule: [
            ms >= c.moderate
              ? 'Duration ≥ ' +
                (ms >= c.verySlow ? c.verySlow : ms >= c.slow ? c.slow : c.moderate) +
                ' ms'
              : '',
            unusual ? 'Above endpoint IQR fence' : '',
          ]
            .filter(Boolean)
            .join(' · '),
          explanation:
            ms +
            ' ms total. ' +
            (wait === null ? 'Waiting time unavailable.' : wait + ' ms waiting for a response.') +
            (unusual ? ' Unusual for this endpoint and type.' : ''),
          recommendation:
            'Compare DNS, connection, waiting and download timings. Check network latency, caching, server processing and upstream dependencies.',
        }),
      );
    }
  }
  return out;
};
