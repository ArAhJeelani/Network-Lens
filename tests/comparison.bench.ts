import { it } from 'vitest';
import { compareSessions } from '../src/comparison/engine';
import { percentile } from '../src/analysis/statistics';
import { pair } from './pairs';
it('compares seeded pairs', () => {
  for (const n of [100, 1000, 10000, 50000]) {
    const t = performance.now(),
      [a, b] = pair(n),
      generation = performance.now() - t;
    for (let i = 0; i < 3; i++) compareSessions(a, b);
    const before = process.memoryUsage().heapUsed;
    const runs = Array.from({ length: 15 }, () => {
      const c = compareSessions(a, b);
      return { total: c.elapsed, ...c.timing };
    });
    const stats = (key: keyof (typeof runs)[number]) =>
      [0.5, 0.95].map(
        (p) =>
          +percentile(
            runs.map((r) => r[key]).sort((a, b) => a - b),
            p,
          )!.toFixed(2),
      );
    process.stdout.write(
      JSON.stringify({
        n,
        generation,
        matching: stats('matching'),
        aggregation: stats('aggregation'),
        regression: stats('regression'),
        total: stats('total'),
        rate: Math.round((n * 2000) / stats('total')[0]!),
        heapDelta: process.memoryUsage().heapUsed - before,
        identical: compareSessions(a, a).elapsed,
      }) + '\n',
    );
  }
}, 240000);
