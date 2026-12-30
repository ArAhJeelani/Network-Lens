import type { Root } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { pair } from './pairs';
import { repository } from '../src/storage/database';
import { compareSessions } from '../src/comparison/engine';
import { ComparisonTable } from '../src/panel/ComparisonTable';
import { percentile } from '../src/analysis/statistics';
import { runAnalysis } from '../src/performance/run';
import type { Row } from '../src/analysis/types';
const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
async function paint() {
  await frame();
  await frame();
}
function stats(values: number[]) {
  return [0.5, 0.95].map(
    (p) =>
      +percentile(
        values.sort((a, b) => a - b),
        p,
      )!.toFixed(2),
  );
}
async function reuseTest(rows: readonly Row[]) {
  const worker = new Worker(new URL('../src/performance/worker.ts', import.meta.url), {
    type: 'module',
  });
  const fresh: number[] = [],
    reuse: number[] = [];
  try {
    for (let i = 0; i < 8; i++) {
      const t = performance.now();
      const expected = await runAnalysis(rows, new AbortController().signal);
      const mid = performance.now();
      await new Promise<void>((resolve, reject) => {
        worker.onmessage = (e) =>
          e.data.report?.total === expected.total ? resolve() : reject(Error('worker mismatch'));
        worker.onerror = reject;
        function send(start: number) {
          const end = start + 2000,
            last = end >= rows.length;
          worker.postMessage({ rows: rows.slice(start, end), last });
          if (!last) setTimeout(() => send(end), 0);
        }
        send(0);
      });
      if (i) {
        fresh.push(mid - t);
        reuse.push(performance.now() - mid);
      }
    }
    return { fresh: stats(fresh), reuse: stats(reuse) };
  } finally {
    worker.terminate();
  }
}
export async function storageBench(n: number, root: Root) {
  const db = await repository();
  const t = performance.now(),
    [a, b] = pair(n),
    generation = performance.now() - t;
  const c = compareSessions(a, b);
  const samples: Record<string, number[]> = {};
  const long: number[] = [];
  const observer = new PerformanceObserver((entries) =>
    long.push(...entries.getEntries().map((e) => e.duration)),
  );
  await paint();
  observer.observe({ type: 'longtask' });
  for (let i = 0; i < 13; i++) {
    async function measure(key: string, fn: () => Promise<unknown>) {
      const start = performance.now();
      await fn();
      if (i >= 2) (samples[key] ??= []).push(performance.now() - start);
    }
    await measure('save', () => db.save(a));
    await measure('list', () => db.list());
    await measure('load', async () => {
      if ((await db.load(a.meta.id)).rows.length !== n) throw Error('Row count mismatch');
    });
    await measure('delete', () => db.remove([a.meta.id]));
    await measure('render', async () => {
      flushSync(() =>
        root.render(
          <main className="library">
            <ComparisonTable key={i} c={c} open={() => {}} />
          </main>,
        ),
      );
      await paint();
    });
    await measure('scroll', async () => {
      document.querySelector('.endpoints')!.scrollTop = 300;
      await paint();
    });
  }
  observer.disconnect();
  return {
    n,
    generation,
    groups: c.endpoints.length,
    long: long.length,
    maxTask: Math.max(...long, 0),
    ...Object.fromEntries(Object.entries(samples).map(([key, v]) => [key, stats(v)])),
    worker: n === 10000 ? await reuseTest(a.rows) : null,
  };
}
