import { analyze, type Report } from '../analysis/engine';
import type { Row } from '../analysis/types';
import type { Job, Reply } from './worker';
export function runAnalysis(rows: readonly Row[], signal: AbortSignal) {
  signal.throwIfAborted();
  if (rows.length < 5000) return Promise.resolve(analyze(rows));
  return new Promise<Report>((resolve, reject) => {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    let timer: ReturnType<typeof setTimeout> | undefined;
    function finish(report?: Report) {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      worker.terminate();
      if (report) resolve(report);
      else reject(new Error('Analysis interrupted'));
    }
    function cancel() {
      finish();
    }
    signal.addEventListener('abort', cancel);
    worker.onmessage = ({ data }: MessageEvent<Reply>) =>
      finish('report' in data ? data.report : undefined);
    worker.onerror = worker.onmessageerror = cancel;
    // Yield between structured clones to let the panel service input.
    function send(start: number) {
      const end = start + 2000,
        last = end >= rows.length;
      try {
        worker.postMessage({ rows: rows.slice(start, end), last } satisfies Job);
        if (!last) timer = setTimeout(() => send(end), 0);
      } catch {
        cancel();
      }
    }
    send(0);
  });
}
