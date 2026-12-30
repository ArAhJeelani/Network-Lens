import { defaults } from './config';
import { levels, confidence, group, type Row, type Finding } from './types';
import { statistics } from './statistics';
import { duplicates, excessive } from './repetition';
import { slow } from './latency';
import { oversized } from './size';
import { errors } from './errors';
export const detectors = { duplicates, excessive, slow, oversized, errors };
export function priority(a: Finding, b: Finding) {
  return (
    levels.indexOf(a.severity) - levels.indexOf(b.severity) ||
    confidence.indexOf(a.confidence) - confidence.indexOf(b.confidence) ||
    b.count - a.count ||
    (b.transfer ?? -1) - (a.transfer ?? -1) ||
    (b.latency ?? -1) - (a.latency ?? -1) ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  );
}
export function analyze(input: readonly Row[], config = defaults, clock = () => performance.now()) {
  const start = clock();
  const rows = [...input].sort((a, b) => (a.startedAt ?? Infinity) - (b.startedAt ?? Infinity));
  const timings: Record<string, number> = {};
  const findings: Finding[] = [];
  for (const [name, detect] of Object.entries(detectors)) {
    const t = clock();
    const results = detect(rows, config);
    timings[name] = clock() - t;
    for (const result of results) findings.push(result);
  }
  findings.sort(priority);
  return {
    total: rows.length,
    totalFindings: findings.length,
    findings,
    bySeverity: group(findings, (f) => f.severity),
    byCategory: group(findings, (f) => f.category),
    stats: statistics(rows),
    timings,
    elapsed: clock() - start,
  };
}
export type Report = ReturnType<typeof analyze>;
