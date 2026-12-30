import { useMemo, useRef, useEffect, useReducer, useState } from 'react';
import { Sessions } from './Sessions';
import { Save, type Draft } from './Save';
import type { Session } from '../comparison/types';
import { summary, add } from '../core/view';
import type { View } from '../waterfall/timeline';
import { Capture } from '../core/capture';
import type { NetworkRequest } from '../core/types';
import { average, compare, duration, matches, size, type Sort } from '../core/view';
import { Details } from './Details';

import { Diagnostics } from './Diagnostics';
import { Waterfall } from './Waterfall';
import { runAnalysis } from '../performance/run';
import { type Report } from '../analysis/engine';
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
  const [tab, setTab] = useState('Requests');
  const diagnostics = tab === 'Diagnostics';
  const [focus, setFocus] = useState<string>();
  const [scope, setScope] = useState<Set<string>>();
  const task = useRef<AbortController | null>(null);
  useEffect(() => () => task.current?.abort(), []);
  function show(d: boolean) {
    setFocus(undefined);
    setTab(d ? 'Diagnostics' : 'Requests');
  }
  function inspect(ids: string[]) {
    filter(new Set(ids));
    go(0);
    setQuery('');
    setMethod('');
    setStatus('');
    select(undefined);
    show(false);
  }
  const [report, setReport] = useState<Report>();
  const [state, setState] = useState('');
  const [affected, filter] = useState<Set<string>>();
  const [archive, history] = useState<Session>();
  const [draft, preview] = useState<Draft>();
  const [revision, refreshHistory] = useReducer((n) => n + 1, 0);
  const previous = useRef<Report | undefined>(undefined);
  const alignment = useRef<View | undefined>(undefined);
  const captured = archive?.rows ?? engine.requests;
  const savedStats = useMemo(() => {
    if (!archive) return;
    const totals = summary();
    for (const r of archive.rows) add(totals, r);
    return totals;
  }, [archive]);
  function openSession(data: Session | undefined, target: string, ids?: string[]) {
    task.current?.abort();
    if (!archive) previous.current = report;
    history(data);
    setReport(data ? undefined : previous.current);
    if (!data) previous.current = undefined;
    setState('');
    setScope(undefined);
    setFocus(undefined);
    select(undefined);
    setQuery('');
    setStatus('');
    setMethod('');
    order(undefined);
    go(undefined);
    filter(ids ? new Set(ids) : undefined);
    setTab(target);
    if (!data) alignment.current = undefined;
  }
  async function prepare() {
    const start = engine.started,
      end = engine.stopped ?? Date.now();
    const rows = await engine.snapshot();
    preview({ rows, report: report?.total === rows.length ? report : undefined, start, end });
  }
  const busy = state === 'Analyzing…';
  async function run() {
    task.current?.abort();
    const controller = new AbortController();
    task.current = controller;
    show(true);
    setState('Analyzing…');
    try {
      const snapshot = archive?.rows ?? engine.snapshot();
      await new Promise((resolve) => setTimeout(resolve, 30));
      const result = await runAnalysis(await snapshot, controller.signal);
      if (controller.signal.aborted) return;
      setReport(result);
      setState('');
    } catch {
      if (controller.signal.aborted) return;
      setState('Analysis failed. Retry Analyze Session.');
    }
  }
  const s = savedStats ?? engine.totals;
  const live = engine.recording;
  let rows = tab !== 'Requests' ? [] : captured;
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
          ●{' '}
          {live
            ? archive
              ? 'Live recording continues'
              : 'Recording'
            : s.count
              ? 'Stopped'
              : 'Idle'}
        </span>
        {archive ? (
          <>
            <span className="historical">Saved · {archive.meta.name}</span>
            <button onClick={() => openSession(undefined, 'Requests')}>
              Return to live ({engine.requests.length})
            </button>
          </>
        ) : (
          <>
            <button className="start" disabled={live} onClick={() => engine.start()}>
              Start recording
            </button>
            <button disabled={!live} onClick={() => engine.stop()}>
              Stop recording
            </button>
            <button
              onClick={() => {
                task.current?.abort();
                setScope(undefined);
                setFocus(undefined);
                setReport(undefined);
                filter(undefined);
                setState('');
                select(undefined);
                setMethod('');
                setQuery('');
                setStatus('');
                go(undefined);
                previous.current = undefined;
                engine.clear();
              }}
            >
              Clear
            </button>
            <button disabled={!s.count} onClick={() => void prepare()}>
              Save Session
            </button>
          </>
        )}
      </header>
      {draft && (
        <Save
          draft={draft}
          close={(saved) => {
            preview(undefined);
            if (saved) {
              refreshHistory();
              setTab('Sessions');
            }
          }}
        />
      )}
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
        <button aria-pressed={tab === 'Requests'} onClick={() => show(false)}>
          Requests
        </button>
        <button aria-pressed={diagnostics} onClick={() => show(true)}>
          Diagnostics{report && report.total !== s.count ? ' · Outdated' : ''}
        </button>
        <button aria-pressed={tab === 'Waterfall'} onClick={() => setTab('Waterfall')}>
          Waterfall
        </button>
        {['Sessions', 'Compare'].map((name) => (
          <button key={name} aria-pressed={tab === name} onClick={() => setTab(name)}>
            {name}
          </button>
        ))}
        <button disabled={!s.count} onClick={run}>
          {busy ? 'Restart analysis' : 'Analyze Session'}
        </button>
        {tab === 'Requests' && affected && (
          <button
            onClick={() => {
              filter(undefined);
              go(undefined);
            }}
          >
            Remove affected filter ×
          </button>
        )}
        {diagnostics && focus && <button onClick={() => setFocus(undefined)}>All findings</button>}
      </nav>
      <Sessions
        tab={tab}
        revision={revision}
        change={setTab}
        active={archive?.meta.id}
        deleted={(ids) => {
          if (archive && ids.includes(archive.meta.id)) openSession(undefined, tab);
        }}
        open={openSession}
      />
      {tab === 'Compare' || tab === 'Sessions' ? null : tab === 'Waterfall' ? (
        <Waterfall
          key={s.count ? 'active' : 'empty'}
          rows={captured}
          alignment={archive ? alignment : undefined}
          report={report}
          scope={scope}
          clearScope={() => setScope(undefined)}
          inspect={inspect}
          finding={(id) => {
            setFocus(id);
            setTab('Diagnostics');
          }}
        />
      ) : diagnostics ? (
        <Diagnostics
          key={focus ?? report?.elapsed}
          focus={focus}
          waterfall={(ids) => {
            setScope(new Set(ids));
            setTab('Waterfall');
          }}
          state={state}
          report={report}
          count={s.count}
          view={inspect}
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
            {selected && (
              <Details row={selected} close={() => select(undefined)}>
                <button
                  onClick={() => {
                    setScope(new Set([selected.id]));
                    setTab('Waterfall');
                  }}
                >
                  Show in Waterfall
                </button>
              </Details>
            )}
          </article>
        </>
      )}
    </main>
  );
}
