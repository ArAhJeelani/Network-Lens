import { useEffect, useReducer, useState } from 'react';
import { Capture } from '../core/capture';
import type { NetworkRequest } from '../core/types';
import { average, compare, duration, matches, size, type Sort } from '../core/view';
import { Details } from './Details';

import { Diagnostics } from './Diagnostics';
import { analyze, type Report } from '../analysis/engine';
const limit = 200;
export function App({ listen }: { listen: ConstructorParameters<typeof Capture>[0] }) {
  const [, refresh] = useReducer((n) => n + 1, 0);
  const [engine] = useState(() => new Capture(listen, refresh));
  useEffect(() => () => engine.stop(), [engine]);
  const [query, setQuery] = useState(''),
    [method, setMethod] = useState(''),
    [status, setStatus] = useState('');
  const [sort, order] = useState<Sort>();
  const [selected, select] = useState<NetworkRequest>();
  const [page, go] = useState<number>();
  const [diagnostics, show] = useState(false);
  const [report, setReport] = useState<Report>();
  const [state, setState] = useState('');
  const [affected, filter] = useState<Set<string>>();
  const busy = state === 'Analyzing…';
  async function run() {
    show(true);
    setState('Analyzing…');
    try {
      const snapshot = engine.snapshot();
      await new Promise((resolve) => setTimeout(resolve, 30));
      setReport(analyze(await snapshot));
      setState('');
    } catch {
      setState('Analysis failed. Retry Analyze Session.');
    }
  }
  const s = engine.totals;
  const live = engine.recording;
  let rows = diagnostics ? [] : engine.requests;
  if (affected) rows = rows.filter((r) => affected.has(r.id));
  if (query || method || status) rows = rows.filter((r) => matches(r, query, method, status));
  if (sort) rows = [...rows].sort((a, b) => compare(a, b, sort));
  const last = Math.max(0, Math.ceil(rows.length / limit) - 1);
  const current = Math.min(page ?? (sort ? 0 : last), last);
  function heading(key: Sort['key'], label: string) {
    const active = sort?.key === key;
    return (
      <th aria-sort={active ? (sort.desc ? 'descending' : 'ascending') : 'none'}>
        <button
          onClick={() => {
            order(active && !sort.desc ? undefined : { key, desc: !active });
            go(undefined);
          }}
        >
          {label} {active ? (sort.desc ? '↓' : '↑') : '↕'}
        </button>
      </th>
    );
  }
  return (
    <main>
      <header>
        <strong>
          <img src="icons/icon-16.png" alt="" /> Network Lens
        </strong>
        <span role="status" className={live ? 'live' : ''}>
          ● {live ? 'Recording' : s.count ? 'Stopped' : 'Idle'}
        </span>
        <button className="start" disabled={live} onClick={() => engine.start()}>
          Start recording
        </button>
        <button disabled={!live} onClick={() => engine.stop()}>
          Stop recording
        </button>
        <button
          disabled={busy}
          onClick={() => {
            setReport(undefined);
            filter(undefined);
            setState('');
            select(undefined);
            setMethod('');
            setQuery('');
            setStatus('');
            go(undefined);
            engine.clear();
          }}
        >
          Clear
        </button>
      </header>
      <section>
        <span>
          Requests <b>{s.count}</b>
        </span>
        <span>
          Transferred <b>{s.count && s.missing === s.count ? '—' : size(s.bytes)}</b>
          {s.missing > 0 && ' (' + s.missing + ' unknown)'}
        </span>
        <span>
          Avg duration <b>{duration(average(s))}</b>
        </span>
        <span>
          HTTP errors <b className={s.errors ? 'bad' : ''}>{s.errors}</b>
        </span>
      </section>
      <nav aria-label="Views">
        <button aria-pressed={!diagnostics} onClick={() => show(false)}>
          Requests
        </button>
        <button aria-pressed={diagnostics} onClick={() => show(true)}>
          Diagnostics{report && report.total !== s.count ? ' · Outdated' : ''}
        </button>
        <button disabled={busy || !s.count} onClick={run}>
          Analyze Session
        </button>
        {!diagnostics && affected && (
          <button
            onClick={() => {
              filter(undefined);
              go(undefined);
            }}
          >
            Remove affected filter ×
          </button>
        )}
      </nav>
      {diagnostics ? (
        <Diagnostics
          key={report?.elapsed}
          state={state}
          report={report}
          count={s.count}
          view={(ids) => {
            filter(new Set(ids));
            go(0);
            setQuery('');
            setMethod('');
            setStatus('');
            select(undefined);
            show(false);
          }}
        />
      ) : (
        <>
          <nav onChange={() => go(undefined)}>
            <input
              type="search"
              placeholder="Search URLs"
              aria-label="Search URLs"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <select aria-label="Method" value={method} onChange={(e) => setMethod(e.target.value)}>
              <option value="">All methods</option>
              {[...s.methods].sort().map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
            <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All statuses</option>
              {['1xx', '2xx', '3xx', '4xx', '5xx', 'Unknown'].map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
            {last > 0 && (
              <>
                <button disabled={!current} onClick={() => go(current - 1)}>
                  Previous
                </button>
                {current + 1} / {last + 1}
                <button disabled={current === last} onClick={() => go(current + 1)}>
                  Next
                </button>
                <button onClick={() => go(sort ? last : undefined)}>Last</button>
              </>
            )}
          </nav>
          <article>
            <div className="list" key={current}>
              <table>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Method</th>
                    {heading('status', 'Status')}
                    <th>Domain</th>
                    <th>Type</th>
                    {heading('transferSize', 'Size')}
                    {heading('duration', 'Duration')}
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(current * limit, (current + 1) * limit).map((r) => (
                    <tr key={r.id} aria-selected={selected === r} onClick={() => select(r)}>
                      <td>
                        <button title={r.url}>{r.pathname.split('/').pop() || r.pathname}</button>
                      </td>
                      <td>{r.method ?? '—'}</td>
                      <td data-code={r.status}>{r.status ?? '—'}</td>
                      <td title={r.hostname}>{r.hostname}</td>
                      <td>{r.resourceType ?? r.mimeType ?? '—'}</td>
                      <td>{size(r.transferSize)}</td>
                      <td>{duration(r.duration)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!rows.length && (
                <div className="empty">
                  <strong>
                    {s.count
                      ? 'No matching requests'
                      : live
                        ? 'Listening for requests'
                        : 'No requests recorded'}
                  </strong>
                  <p>
                    {s.count
                      ? 'Change the URL, method or status filter.'
                      : live
                        ? 'Reload or interact with the inspected page.'
                        : 'Start recording, then reload the inspected page.'}
                  </p>
                </div>
              )}
            </div>
            {selected && <Details row={selected} close={() => select(undefined)} />}
          </article>
        </>
      )}
    </main>
  );
}
