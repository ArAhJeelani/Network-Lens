import { snapshot } from './serialization';
import { message, repository } from './database';
import type { Row } from '../analysis/types';
import { blank, type Notes, type Session, type Meta } from '../comparison/types';
import type { Report } from '../analysis/engine';
export type Input =
  | { kind: 'rows'; rows: Row[] }
  | {
      kind: 'prepare';
      strict: boolean;
      start: number | null;
      end: number | null;
      report?: Pick<Report, 'total' | 'findings'> | undefined;
    }
  | { kind: 'page'; page: number }
  | { kind: 'save'; notes: Notes };
export type Output = { meta: Meta; rows: readonly Row[] } | { error: string } | { saved: true };
const rows: Row[] = [];
let ready: Session | undefined;
self.onmessage = async ({ data }: MessageEvent<Input>) => {
  try {
    if (data.kind === 'rows') {
      rows.push(...data.rows);
      return;
    }
    if (data.kind === 'prepare')
      ready = snapshot(rows, blank, data.strict, data.report, data.start, data.end);
    if (!ready) throw Error('No snapshot');
    if (data.kind === 'save') {
      await (await repository()).save({ ...ready, meta: { ...ready.meta, ...data.notes } });
      self.postMessage({ saved: true } satisfies Output);
    } else {
      const first = data.kind === 'page' ? data.page * 25 : 0;
      self.postMessage({
        meta: ready.meta,
        rows: ready.rows.slice(first, first + 25),
      } satisfies Output);
    }
  } catch (e) {
    self.postMessage({ error: message(e) } satisfies Output);
  }
};
