import type { Options } from '../comparison/types';
import type { Comparison } from '../comparison/engine';
export type Job = { a: string; b: string; options: Options; reanalyze: boolean };
export type Reply = { comparison: Comparison } | { error: true };
export function compareSaved(job: Job, signal: AbortSignal) {
  return new Promise<Comparison>((resolve, reject) => {
    signal.throwIfAborted();
    const worker = new Worker(new URL('./comparison.worker.ts', import.meta.url), {
      type: 'module',
    });
    function stop(value?: Comparison) {
      worker.terminate();
      signal.removeEventListener('abort', abort);
      if (value) resolve(value);
      else reject(Error('Comparison interrupted'));
    }
    function abort() {
      stop();
    }
    signal.addEventListener('abort', abort);
    worker.onmessage = ({ data }: MessageEvent<Reply>) =>
      stop('comparison' in data ? data.comparison : undefined);
    worker.onerror = worker.onmessageerror = abort;
    try {
      worker.postMessage(job);
    } catch {
      abort();
    }
  });
}
