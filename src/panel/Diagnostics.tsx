import { useState } from 'react';
import type { Report } from '../analysis/engine';
import { levels, categories } from '../analysis/types';
import { duration, size } from '../core/view';

export function Diagnostics({
  report,
  count,
  state,
  view,
  waterfall,
  focus,
}: {
  report: Report | undefined;
  count: number;
  state: string;
  view: (ids: string[]) => void;
  waterfall?: (ids: string[]) => void;
  focus?: string | undefined;
}) {
  const [severity, setSeverity] = useState(''),
    [category, setCategory] = useState('');
  const [limit, setLimit] = useState(100);
  if (!report || state)
    return (
      <div className="empty" role="status">
        {state ||
          (count ? 'Choose Analyze Session to inspect the recording.' : 'No recorded requests')}
      </div>
    );
  const rows = report.findings.filter(
    (f) =>
      (!focus || focus === f.id) &&
      (!severity || severity === f.severity) &&
      (!category || category === f.category),
  );
  const total = (key: string) =>
    report.byCategory
      .get(key)
      ?.reduce((sum, f) => sum + f.count - (key === 'Duplicate' ? 1 : 0), 0) ?? 0;
  const stats = report.stats;
  return (
    <div className="report">
      <section role="status">
        <b>{count !== report.total ? 'Outdated · analyze again' : 'Analysis complete'}</b>
        {report.total} requests · {duration(report.elapsed)}
        <span>
          Findings <b>{report.totalFindings}</b>
        </span>
        <span>
          High priority{' '}
          <b>
            {(report.bySeverity.get('Critical')?.length ?? 0) +
              (report.bySeverity.get('High')?.length ?? 0)}
          </b>
        </span>
        Potential duplicates {total('Duplicate')} · Slow requests {total('Latency')} · Oversized
        resources {total('Size')} · HTTP errors {total('HTTP')}
      </section>
      <nav>
        <select
          aria-label="Severity"
          value={severity}
          onChange={(e) => setSeverity(e.target.value)}
        >
          <option value="">All severities</option>
          {levels.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <select
          aria-label="Category"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="">All categories</option>
          {categories.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        {rows.length} findings · Median {duration(stats.median)} · P95 {duration(stats.p95)}
      </nav>
      <div className="results">
        {!rows.length && (
          <div className="empty">
            {report.totalFindings ? 'No matching findings' : 'No issues detected'}
          </div>
        )}
        {rows.slice(0, limit).map((f) => (
          <details key={f.id} open={focus === f.id || undefined}>
            <summary>
              <b data-level={f.severity}>{f.severity}</b> · {f.category} · {f.title}
              <small>
                {f.count} affected · {f.confidence} confidence · Known transfer {size(f.transfer)} ·
                Max duration {duration(f.latency)}
              </small>
            </summary>
            <p>{f.explanation}</p>
            <p>Rule · {f.rule}</p>
            <p>
              {Object.entries(f.measured)
                .map(([k, v]) => k.replace(/([A-Z])/g, ' $1').toLowerCase() + ' ' + (v ?? '—'))
                .join(' · ')}
            </p>
            {f.avoidableBytes !== null && (
              <p>
                Estimate if all repeats were unnecessary · {size(f.avoidableBytes)} potentially
                avoidable
              </p>
            )}
            <p>
              <b>Investigate</b> {f.recommendation}
            </p>
            <button onClick={() => view(f.requestIds)}>View affected requests</button>
            {waterfall && (
              <button onClick={() => waterfall(f.requestIds)}>Open in Waterfall</button>
            )}
          </details>
        ))}
        {rows.length > limit && (
          <button onClick={() => setLimit(limit + 100)}>Show more findings</button>
        )}
      </div>
    </div>
  );
}
