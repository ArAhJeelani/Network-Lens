import { useMemo, useState } from 'react';
import type { Comparison, Endpoint } from '../comparison/engine';
import { duration, size } from '../core/view';
import { Checks } from './Budgets';
import { recommendation } from '../comparison/regression';
export type Navigate = (
  id: string,
  tab: 'Requests' | 'Waterfall' | 'Diagnostics',
  ids?: string[],
) => void;
const signed = (n: number | null) => (n === null ? '—' : (n > 0 ? '+' : '') + Number(n.toFixed(2)));
const num = (n: number | null) => (n === null ? '—' : Number(n.toFixed(2)));
function bars(a: number | null, b: number | null) {
  const max = Math.max(a ?? 0, b ?? 0, 1);
  return (
    <div className="bars" aria-label={'Before ' + num(a) + ' after ' + num(b)}>
      <i style={{ width: (100 * (a ?? 0)) / max + '%' }} />
      <i style={{ width: (100 * (b ?? 0)) / max + '%' }} />
    </div>
  );
}
function Overview({ c }: { c: Comparison }) {
  return (
    <table>
      <thead>
        <tr>
          {[
            'Metric',
            'Baseline',
            'Candidate',
            'Before / after',
            'Difference',
            'Change %',
            'Assessment',
            'Evidence',
          ].map((x) => (
            <th key={x}>{x}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {c.metrics.map((d) => (
          <tr key={d.metric}>
            <td>{d.metric}</td>
            <td>{num(d.baseline)}</td>
            <td>{num(d.candidate)}</td>
            <td>
              {d.evidence.startsWith('Incomplete') ? 'Partial' : bars(d.baseline, d.candidate)}
            </td>
            <td>{signed(d.difference)}</td>
            <td>{signed(d.percent)}</td>
            <td data-result={d.classification}>{d.classification}</td>
            <td title={d.evidence}>
              {d.evidence} · {d.confidence}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
export function ComparisonTable({ c, open }: { c: Comparison; open: Navigate }) {
  const [query, search] = useState(''),
    [domain, host] = useState(''),
    [type, resource] = useState(''),
    [status, filter] = useState(''),
    [sort, order] = useState('Name'),
    [page, go] = useState(0),
    [selected, select] = useState<Endpoint>();
  const list = useMemo(() => {
    const data = c.endpoints.filter(
      (e) =>
        (e.method + ' ' + e.name).toLowerCase().includes(query.toLowerCase()) &&
        e.domain.includes(domain.toLowerCase()) &&
        (!type || e.type === type) &&
        (!status || (status === 'Ambiguous' ? e.ambiguous : e.status === status)),
    );
    const score = (e: Endpoint) =>
      sort === 'Count'
        ? Math.abs(e.count)
        : Math.abs((sort === 'Latency' ? e.median : e.bytes) ?? 0);
    return data.sort((a, b) =>
      sort === 'Name' ? a.name.localeCompare(b.name) : score(b) - score(a),
    );
  }, [c, query, domain, type, status, sort]);
  const ranks = useMemo(
    () =>
      ['median', 'bytes'].map((key) => {
        const k = key as 'median' | 'bytes';
        return c.endpoints
          .filter((e) => e[k])
          .sort((x, y) => Math.abs(y[k]!) - Math.abs(x[k]!))
          .slice(0, 5);
      }),
    [c],
  );
  return (
    <>
      <section className="headline">
        {c.metrics
          .filter((m) => ['count', 'bytes', 'p95', 'errors'].includes(m.metric))
          .map((m) => (
            <span key={m.metric}>
              {
                (
                  {
                    count: 'Requests',
                    bytes: 'Known bytes',
                    p95: 'P95 ms',
                    errors: 'HTTP errors',
                  } as Record<string, string>
                )[m.metric]
              }{' '}
              <b>
                {num(m.baseline)} → {num(m.candidate)}
              </b>
              {m.evidence.startsWith('Incomplete') ? ' (partial)' : ''}{' '}
              <b data-result={m.classification}>{signed(m.difference)}</b>
            </span>
          ))}
      </section>
      <details>
        <summary>
          Overview · {c.elapsed.toFixed(1)} ms comparison · durations in ms · sizes in bytes · rates
          in %
        </summary>
        <Overview c={c} />
      </details>
      <details>
        <summary>Regressions ({c.regressions.length}) · session metrics</summary>
        {c.regressions.map((r) => (
          <div className="notice" key={r.id}>
            <b data-result="Regressed">
              {r.severity} · {r.metric} {signed(r.difference)}
            </b>{' '}
            · {r.confidence} confidence · threshold {r.threshold?.absolute} and{' '}
            {r.threshold?.relative}%
            <p>
              {r.recommendation} {r.limitations}
            </p>
            {r.contributors.map((v, i) => (
              <p key={i}>
                {i + 1}. {v.name} {signed(v.difference)}
              </p>
            ))}
          </div>
        ))}
      </details>
      <details>
        <summary>Improvements ({c.improvements.length})</summary>
        {c.improvements.map((m) => (
          <p key={m.metric} data-result="Improved">
            {m.metric} {signed(m.difference)} · {signed(m.percent)}%
          </p>
        ))}
      </details>
      <details>
        <summary>Resources and domains</summary>
        <table>
          <thead>
            <tr>
              {[
                'Type / domain',
                'Requests before → after',
                'Count',
                'Bytes before → after',
                'Transfer',
              ].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...c.resources, ...c.domains].map((r, i) => (
              <tr key={i}>
                <td>{r.name}</td>
                <td>
                  {r.left.count} → {r.right.count} ({signed(r.count)})
                </td>
                <td>{bars(r.left.count, r.right.count)}</td>
                <td>
                  {num(r.left.bytes)} → {num(r.right.bytes)} ({signed(r.bytes)})
                </td>
                <td>{bars(r.left.bytes, r.right.bytes)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
      <details>
        <summary>Performance budgets · candidate · {c.violations.length} failed</summary>
        <Checks values={c.budgets} />
      </details>
      <details>
        <summary>Largest endpoint changes</summary>
        {ranks.map((rows, i) => (
          <div key={i}>
            <strong>{i ? 'Transfer bytes' : 'Median ms'}</strong>
            {rows.map((e, j) => (
              <p key={j}>
                {e.name} {signed(i ? e.bytes : e.median)}
                {bars(i ? e.left.bytes : e.left.median, i ? e.right.bytes : e.right.median)}
              </p>
            ))}
          </div>
        ))}
      </details>
      <nav
        onChange={() => {
          go(0);
          select(undefined);
        }}
      >
        <strong>Endpoints · {list.length}</strong>
        <input
          aria-label="Find endpoint"
          placeholder="Find endpoint"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <input
          aria-label="Domain filter"
          placeholder="Domain"
          value={domain}
          onChange={(e) => host(e.target.value)}
        />
        <select aria-label="Change filter" value={status} onChange={(e) => filter(e.target.value)}>
          <option value="">All changes</option>
          {[
            'Regressed',
            'Improved',
            'Newly introduced',
            'Removed',
            'Ambiguous',
            'Unchanged',
            'Inconclusive',
          ].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        <select
          aria-label="Resource filter"
          value={type}
          onChange={(e) => resource(e.target.value)}
        >
          <option value="">All types</option>
          {c.resources.map((k) => (
            <option key={k.name}>{k.name}</option>
          ))}
        </select>
        <select aria-label="Sort endpoints" value={sort} onChange={(e) => order(e.target.value)}>
          {['Name', 'Latency', 'Transfer', 'Count'].map((k) => (
            <option key={k} value={k}>
              Sort · {k}
            </option>
          ))}
        </select>
        <button disabled={!page} onClick={() => go(page - 1)}>
          Previous
        </button>
        {page + 1}
        <button disabled={(page + 1) * 50 >= list.length} onClick={() => go(page + 1)}>
          Next
        </button>
      </nav>
      {selected && (
        <section className="inspect">
          <strong>
            {selected.method} {selected.name} · {selected.level} · {selected.type}
          </strong>
          <button onClick={() => select(undefined)}>Close</button>
          {(['left', 'right'] as const).map((k) => {
            const x = selected[k],
              left = k === 'left';
            return (
              <p key={k}>
                <button
                  disabled={!x.count}
                  onClick={() =>
                    open(
                      left ? c.baselineId : c.candidateId,
                      'Requests',
                      left ? selected.baselineIds : selected.candidateIds,
                    )
                  }
                >
                  {left ? 'Baseline requests' : 'Candidate requests'}
                </button>
                {x.samples} timed · mean {duration(x.mean)} · median {duration(x.median)} · P95{' '}
                {duration(x.p95)} {x.samples < 20 ? '(small sample)' : ''} · range {duration(x.min)}{' '}
                – {duration(x.max)} · {size(x.knownBytes)} known ({x.missing} unknown) · {x.errors}{' '}
                errors · rate {x.errorRate === null ? '—' : num(x.errorRate) + '%'} · findings{' '}
                {x.findings ? JSON.stringify(x.findings) : 'unavailable'}
              </p>
            );
          })}
          {selected.changes
            .filter((m) => m.classification === 'Regressed' || m.classification === 'Improved')
            .map((m) => (
              <p data-result={m.classification} key={m.metric}>
                {m.metric} {signed(m.difference)} · {recommendation(m.metric)}
              </p>
            ))}
        </section>
      )}
      {!list.length && <p>No matching endpoints</p>}
      <div className="endpoints">
        <table>
          <thead>
            <tr>
              {[
                'Endpoint',
                'Method',
                'Before',
                'After',
                'Δ count',
                'Median before',
                'Median after',
                'Δ ms',
                'Δ bytes',
                'Status',
                'Confidence',
              ].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {list.slice(page * 50, page * 50 + 50).map((e, i) => (
              <tr key={i} onClick={() => select(e)}>
                <td>
                  <button title={e.name}>{e.name}</button>
                </td>
                <td>{e.method}</td>
                <td>{e.left.count}</td>
                <td>{e.right.count}</td>
                <td>{signed(e.count)}</td>
                <td>{duration(e.left.median)}</td>
                <td>{duration(e.right.median)}</td>
                <td>{signed(e.median)}</td>
                <td>{signed(e.bytes)}</td>
                <td data-result={e.status}>{e.status}</td>
                <td>
                  {e.confidence} · {e.level}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
