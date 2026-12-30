import { analyze, type Report } from '../analysis/engine';
import type { Row } from '../analysis/types';
export type Job = { rows: readonly Row[]; last: boolean };
export type Reply = { report: Report } | { error: true };
const session: Row[] = [];
self.onmessage = ({ data }: MessageEvent<Job>) => {
  try {
    session.push(...data.rows);
    if (data.last) {
      self.postMessage({ report: analyze(session) } satisfies Reply);
      session.length = 0;
    }
  } catch {
    self.postMessage({ error: true } satisfies Reply);
  }
};
