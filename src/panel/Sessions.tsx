import { useEffect, useRef, useState } from 'react';
import type { Meta, Profile, Session } from '../comparison/types';
import type { Comparison } from '../comparison/engine';
import { compareSaved } from '../performance/compare';
import { options } from '../comparison/regression';
import { repository, message } from '../storage/database';
import { duration, size } from '../core/view';
import { Save } from './Save';
import { ComparisonTable, type Navigate } from './ComparisonTable';
import { RecordingReport, ReportExport } from './Report';
import { Budgets } from './Budgets';
import './sessions.css';

type Props = {
  tab: string;
  change: (tab: string) => void;
  revision: number;
  open: (s: Session, tab: string, ids?: string[]) => void;
  deleted: (ids: string[]) => void;
  active: string | undefined;
};
export function Sessions({ tab, change, revision, open, deleted, active }: Props) {
  const [history, store] = useState<Meta[]>([]),
    [error, fail] = useState(''),
    [busy, wait] = useState(''),
    [editing, edit] = useState<Meta>(),
    [days, keep] = useState(0),
    [storage, estimate] = useState<StorageEstimate>(),
    [profiles, setProfiles] = useState<Profile[]>([]);
  const [summary, summarize] = useState('');
  const [search, find] = useState(''),
    [domain, host] = useState(''),
    [tag, label] = useState(''),
    [date, day] = useState(''),
    [sort, order] = useState('Recent'),
    [page, go] = useState(0),
    [selected, choose] = useState<string[]>([]);
  const [base, setBase] = useState(''),
    [candidate, setCandidate] = useState(''),
    [profile, pick] = useState(''),
    [config, set] = useState(options),
    [result, report] = useState<Comparison>();
  const task = useRef<AbortController | null>(null);
  const enabled = tab === 'Sessions' || tab === 'Compare';
  function cancel() {
    task.current?.abort();
    wait('');
  }
  function invalidate() {
    cancel();
    report(undefined);
  }
  async function refresh() {
    fail('');
    try {
      const db = await repository();
      await db.retain();
      const [list, prefs] = await Promise.all([db.list(), db.settings()]);
      store(list);
      setProfiles(prefs.profiles);
      keep(prefs.days);
      const ids = new Set(list.map((m) => m.id));
      setBase((old) => (ids.has(old) ? old : (list.find((m) => m.baseline)?.id ?? '')));
      setCandidate((old) => (ids.has(old) ? old : ''));
      choose((old) => old.filter((id) => ids.has(id)));
      if (active && !ids.has(active)) deleted([active]);
      if (navigator.storage?.estimate)
        void navigator.storage
          .estimate()
          .then(estimate)
          .catch(() => {});
    } catch (e) {
      fail(message(e));
    }
  }
  useEffect(() => {
    if (enabled) {
      wait('Loading history…');
      void refresh().finally(() => wait(''));
    }
    return () => task.current?.abort();
  }, [tab, revision]);
  const a = history.find((m) => m.id === base),
    b = history.find((m) => m.id === candidate);
  async function compare(reanalyze = false) {
    invalidate();
    fail('');
    const controller = new AbortController();
    task.current = controller;
    wait('Comparing…');
    try {
      const c = await compareSaved(
        {
          a: base,
          b: candidate,
          options: { ...config, profile: profiles.find((p) => p.id === profile) },
          reanalyze,
        },
        controller.signal,
      );
      if (!controller.signal.aborted) report(c);
    } catch {
      if (!controller.signal.aborted)
        fail('Comparison failed. Reopen history and check that both recordings still exist.');
    } finally {
      if (!controller.signal.aborted) wait('');
    }
  }
  const navigate: Navigate = async (id, target, ids) => {
    cancel();
    const controller = new AbortController();
    task.current = controller;
    wait('Opening session…');
    try {
      const s = await (await repository()).load(id);
      if (!controller.signal.aborted) {
        wait('');
        open(s, target, ids);
      }
    } catch (e) {
      wait('');
      fail(message(e));
    }
  };
  async function update(fn: (db: Awaited<ReturnType<typeof repository>>) => Promise<void>) {
    invalidate();
    try {
      await fn(await repository());
      await refresh();
    } catch (e) {
      fail(message(e));
    }
  }
  function remove(ids: string[], all = false) {
    if (
      !confirm(
        all
          ? 'Permanently clear all saved recordings, including pinned sessions?'
          : 'Permanently delete ' + ids.length + ' saved recording(s)?',
      )
    )
      return;
    void update(async (db) => {
      if (all) await db.clear();
      else await db.remove(ids);
      deleted(ids);
      choose([]);
      go(0);
    });
  }
  if (!enabled) return null;
  const filtered = history.filter(
    (m) =>
      (m.name + ' ' + m.description + ' ' + m.version)
        .toLowerCase()
        .includes(search.toLowerCase()) &&
      m.origin.includes(domain.toLowerCase()) &&
      m.tags.toLowerCase().includes(tag.toLowerCase()) &&
      (!date || new Date(m.created).toISOString().startsWith(date)),
  );
  filtered.sort((x, y) =>
    sort === 'Name'
      ? x.name.localeCompare(y.name)
      : sort === 'Requests'
        ? y.count - x.count
        : sort === 'Transfer'
          ? y.bytes - x.bytes
          : y.created - x.created,
  );
  const current = Math.min(page, Math.max(0, Math.ceil(filtered.length / 30) - 1));
  return (
    <div className="library">
      {error && (
        <section role="alert">
          {error}
          <button onClick={() => void refresh()}>Retry</button>
        </section>
      )}
      {busy && (
        <section role="status">
          {busy}
          {busy === 'Comparing…' && <button onClick={cancel}>Cancel</button>}
        </section>
      )}
      {tab === 'Sessions' ? (
        <>
          <nav onChange={() => go(0)}>
            <input
              aria-label="Search sessions"
              placeholder="Search sessions"
              value={search}
              onChange={(e) => find(e.target.value)}
            />
            <input
              aria-label="Session domain"
              placeholder="Domain"
              value={domain}
              onChange={(e) => host(e.target.value)}
            />
            <input
              aria-label="Session tag"
              placeholder="Tag"
              value={tag}
              onChange={(e) => label(e.target.value)}
            />
            <input
              aria-label="Date UTC"
              type="date"
              value={date}
              onChange={(e) => day(e.target.value)}
            />
            <select aria-label="Sort history" value={sort} onChange={(e) => order(e.target.value)}>
              {['Recent', 'Name', 'Requests', 'Transfer'].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
            <button disabled={!selected.length} onClick={() => remove(selected)}>
              Delete selected ({selected.length})
            </button>
            <button disabled={!current} onClick={() => go(current - 1)}>
              Previous
            </button>
            {current + 1}
            <button
              disabled={(current + 1) * 30 >= filtered.length}
              onClick={() => go(current + 1)}
            >
              Next
            </button>
          </nav>
          <details>
            <summary>
              Storage · {history.length} sessions · {history.reduce((n, m) => n + m.count, 0)}{' '}
              requests · {size(storage?.usage ?? null)} estimated origin usage
            </summary>
            <p>
              Estimated quota {size(storage?.quota ?? null)} · Largest by request count{' '}
              {history
                .slice()
                .sort((a, b) => b.count - a.count)
                .slice(0, 3)
                .map((m) => m.name + ' (' + m.count + ')')
                .join(', ')}
            </p>
            <nav>
              Retention
              <select
                aria-label="Retention"
                value={days}
                onChange={(e) => {
                  const value = +e.target.value;
                  if (
                    !value ||
                    confirm(
                      'Delete unpinned, non-baseline recordings older than ' +
                        value +
                        ' days now and on future history visits?',
                    )
                  )
                    void update((db) => db.retain(value));
                }}
              >
                {[0, 7, 30, 90].map((d) => (
                  <option key={d} value={d}>
                    {d ? d + ' days' : 'Manual deletion'}
                  </option>
                ))}
              </select>
              <button
                disabled={!history.length}
                onClick={() =>
                  remove(
                    history.map((m) => m.id),
                    true,
                  )
                }
              >
                Clear saved history
              </button>
            </nav>
          </details>
          <Budgets
            history={history}
            profiles={profiles}
            save={(values) => update((db) => db.profiles(values))}
          />
          {history
            .filter((m) => m.id === summary)
            .map((m) => (
              <RecordingReport key={m.id} m={m} />
            ))}
          {!filtered.length && !busy ? (
            <p>
              {history.length
                ? 'No matching recordings'
                : 'No saved recordings. Record requests and choose Save Session.'}
            </p>
          ) : (
            <table className="history">
              <thead>
                <tr>
                  {[
                    'Session name',
                    'Domain',
                    'Date',
                    'Requests',
                    'Known transfer',
                    'P95',
                    'Errors',
                    'Tags',
                    'Actions',
                  ].map((k) => (
                    <th key={k}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.slice(current * 30, current * 30 + 30).map((m) => (
                  <tr key={m.id}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={'Select ' + m.name}
                        checked={selected.includes(m.id)}
                        onChange={(e) =>
                          choose(
                            e.target.checked
                              ? [...selected, m.id]
                              : selected.filter((x) => x !== m.id),
                          )
                        }
                      />
                      <button onClick={() => navigate(m.id, 'Requests')}>{m.name}</button>
                      {m.pinned ? ' · Pinned' : ''}
                      {m.baseline ? ' · Baseline' : ''}
                      <small>
                        {m.version} {m.scenario}
                      </small>
                    </td>
                    <td>{m.origin}</td>
                    <td>{new Date(m.created).toLocaleString()}</td>
                    <td>{m.count}</td>
                    <td>
                      {size(m.bytes)}
                      {m.missing ? ' + ?' : ''}
                    </td>
                    <td>{duration(m.p95)}</td>
                    <td>{m.errors}</td>
                    <td>{m.tags}</td>
                    <td>
                      <button onClick={() => edit(m)}>Edit</button>
                      <button onClick={() => summarize(summary === m.id ? '' : m.id)}>
                        Report
                      </button>
                      <button onClick={() => navigate(m.id, 'Waterfall')}>Waterfall</button>
                      <button onClick={() => navigate(m.id, 'Diagnostics')}>Diagnostics</button>
                      <button
                        onClick={() => {
                          invalidate();
                          setBase(m.id);
                          if (candidate === m.id) setCandidate('');
                        }}
                      >
                        {base === m.id ? 'Baseline selected' : 'Use baseline'}
                      </button>
                      <button
                        onClick={() => {
                          invalidate();
                          setCandidate(m.id);
                          if (base === m.id) setBase('');
                          change('Compare');
                        }}
                      >
                        Use candidate
                      </button>
                      <button onClick={() => remove([m.id])}>Delete</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {editing && (
            <Save
              edit={editing}
              close={(saved) => {
                edit(undefined);
                if (saved) {
                  invalidate();
                  void refresh();
                }
              }}
            />
          )}
        </>
      ) : (
        <>
          <nav>
            {['Baseline', 'Candidate'].map((k, i) => (
              <label key={k}>
                {k}{' '}
                <select
                  aria-label={k}
                  value={i ? candidate : base}
                  onChange={(e) => {
                    invalidate();
                    (i ? setCandidate : setBase)(e.target.value);
                  }}
                >
                  <option value="">Choose session</option>
                  {history.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} · {new Date(m.created).toLocaleString()}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            <button
              onClick={() => {
                invalidate();
                setBase(candidate);
                setCandidate(base);
              }}
            >
              Swap sessions
            </button>
            <select
              aria-label="Budget"
              value={profile}
              onChange={(e) => {
                invalidate();
                pick(e.target.value);
              }}
            >
              <option value="">No budget</option>
              {profiles
                .filter((p) => p.enabled)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </select>
            <button
              className="start"
              disabled={!a || !b || base === candidate}
              onClick={() => void compare()}
            >
              Compare sessions
            </button>
          </nav>
          <details>
            <summary>Matching and regression thresholds</summary>
            <label>
              <input
                type="checkbox"
                checked={config.fingerprints}
                onChange={(e) => {
                  invalidate();
                  set({ ...config, fingerprints: e.target.checked });
                }}
              />{' '}
              Group fingerprinted JS and CSS builds
            </label>
            <p>Route patterns · one per line, e.g. GET /api/users/:id</p>
            <textarea
              aria-label="Routes"
              value={config.routes.join('\n')}
              onChange={(e) => {
                invalidate();
                set({ ...config, routes: e.target.value.split('\n') });
              }}
            />
            {Object.entries(config.rules).map(([key, rule]) => (
              <nav key={key}>
                {key}
                {(['absolute', 'relative'] as const).map((k) => (
                  <label key={k}>
                    {k === 'relative' ? 'Relative %' : 'Absolute'}{' '}
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={rule[k]}
                      onChange={(e) => {
                        invalidate();
                        set({
                          ...config,
                          rules: {
                            ...config.rules,
                            [key]: { ...rule, [k]: Math.max(0, +e.target.value) },
                          },
                        });
                      }}
                    />
                  </label>
                ))}
              </nav>
            ))}
          </details>
          {a && b && result && result.baselineId === base && result.candidateId === candidate ? (
            <>
              <section className="quality">
                <strong>Comparison quality</strong>
                {result.warnings.map((w) => (
                  <span key={w}>{w}</span>
                ))}
              </section>
              <nav>
                <button onClick={() => void compare(true)}>Reanalyze both</button>
                <button onClick={() => navigate(a.id, 'Waterfall')}>Baseline waterfall</button>
                <button onClick={() => navigate(b.id, 'Waterfall')}>Candidate waterfall</button>
              </nav>
              <ReportExport c={result} a={a} b={b} />
              <ComparisonTable c={result} open={navigate} />
            </>
          ) : (
            !busy && (
              <p>
                Choose two different saved sessions to compare. Mark a baseline or manage profiles
                in Sessions.
              </p>
            )
          )}
        </>
      )}
    </div>
  );
}
