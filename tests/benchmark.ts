import { it } from 'vitest';
import { cpus, totalmem, release } from 'node:os';
import { analyze } from '../src/analysis/engine';
import { percentile } from '../src/analysis/statistics';
import { scenario } from './scenarios';
function printLine(...values: unknown[]) {
  process.stdout.write(values.join(' ') + '\n');
}
it('measures seeded sessions', () => {
  printLine(
    process.version,
    process.platform,
    release(),
    cpus()[0]?.model,
    cpus().length,
    Math.round(totalmem() / 2 ** 30),
  );
  for (const n of [100, 1000, 10000, 50000]) {
    const start = performance.now(),
      rows = scenario(n);
    const generation = performance.now() - start;
    for (let i = 0; i < 3; i++) analyze(rows);
    const runs = Array.from({ length: 11 }, () => {
      const { elapsed, timings } = analyze(rows);
      return { elapsed, ...timings } as Record<string, number>;
    });
    function measure(key: string, p = 0.5) {
      return +percentile(
        runs.map((r) => r[key]!).sort((a, b) => a - b),
        p,
      )!.toFixed(4);
    }
    printLine(
      JSON.stringify({
        n,
        generation,
        median: measure('elapsed'),
        p95: measure('elapsed', 0.95),
        rate: Math.round((n * 1000) / measure('elapsed')),
        detectors: Object.fromEntries(
          Object.keys(runs[0]!)
            .slice(1)
            .map((k) => [k, measure(k)]),
        ),
      }),
    );
  }
}, 120000);
