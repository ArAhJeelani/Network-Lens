import { repository } from '../storage/database';
import { analyze } from '../analysis/engine';
import { defaults } from '../analysis/config';
import { version } from '../storage/serialization';
import { compareSessions } from '../comparison/engine';
import type { Job, Reply } from './compare';
self.onmessage = async ({ data }: MessageEvent<Job>) => {
  try {
    const db = await repository();
    const [a, b] = await Promise.all([db.load(data.a), db.load(data.b)]);
    if (data.reanalyze)
      for (const s of [a, b]) {
        s.signals = analyze(s.rows).findings.map((f) => ({
          category: f.category,
          ids: f.requestIds,
        }));
        s.meta.config = defaults;
        s.meta.engine = version;
      }
    const comparison = compareSessions(a, b, data.options);
    if (data.reanalyze)
      comparison.warnings.push(
        'Both recordings reanalyzed with the current defaults. Saved evidence is unchanged.',
      );
    self.postMessage({ comparison } satisfies Reply);
  } catch {
    self.postMessage({ error: true } satisfies Reply);
  }
};
