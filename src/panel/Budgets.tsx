import { useState } from 'react';
import { evaluate, example } from '../comparison/aggregation';
import type { Profile, Meta } from '../comparison/types';
import { repository } from '../storage/database';
export function Checks({ values }: { values: ReturnType<typeof evaluate> }) {
  return values.length ? (
    <table>
      <thead>
        <tr>
          {['Metric', 'Limit', 'Measured', 'Difference', 'Used', 'Result'].map((x) => (
            <th key={x}>{x}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {values.map((b) => (
          <tr key={b.metric}>
            <td>{b.metric}</td>
            <td>{b.limit}</td>
            <td>{b.value ?? '—'}</td>
            <td>{b.difference ?? '—'}</td>
            <td>{b.used === null ? '—' : b.used.toFixed(1) + '%'}</td>
            <td data-result={b.status}>{b.status}</td>
          </tr>
        ))}
      </tbody>
    </table>
  ) : (
    <p>No active limits.</p>
  );
}
const fresh: Profile = { id: '', name: '', enabled: true, limits: {} };
export function Budgets({
  profiles,
  save,
  history,
}: {
  profiles: Profile[];
  save: (p: Profile[]) => Promise<void>;
  history: Meta[];
}) {
  const [draft, set] = useState(fresh),
    [target, pick] = useState(''),
    [values, result] = useState<ReturnType<typeof evaluate>>([]),
    [error, fail] = useState('');
  function edit(p: Profile) {
    set(p);
    result([]);
    fail('');
  }
  return (
    <details>
      <summary>Performance budgets · {profiles.length} profiles</summary>
      <nav>
        <select
          aria-label="Edit profile"
          value={draft.id}
          onChange={(e) => edit(profiles.find((p) => p.id === e.target.value) ?? fresh)}
        >
          <option value="">New profile</option>
          {profiles.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <button onClick={() => edit({ ...fresh, name: 'Mobile example', limits: example })}>
          Use mobile example
        </button>
        Illustrative only · bytes and ms
      </nav>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const p = { ...draft, id: draft.id || crypto.randomUUID() };
          await save([...profiles.filter((x) => x.id !== p.id), p]);
          edit(fresh);
        }}
      >
        <div className="fields">
          <label>
            Profile name
            <input
              required
              value={draft.name}
              onChange={(e) => edit({ ...draft, name: e.target.value })}
            />
          </label>
          <label>
            Enabled
            <input
              type="checkbox"
              checked={draft.enabled}
              onChange={(e) => edit({ ...draft, enabled: e.target.checked })}
            />
          </label>
          {Object.keys(example).map((k) => (
            <label key={k}>
              {k}
              <input
                type="number"
                min="0"
                step="any"
                placeholder="No limit"
                value={draft.limits[k] ?? ''}
                onChange={(e) => {
                  const limits = { ...draft.limits };
                  if (e.target.value === '') delete limits[k];
                  else limits[k] = +e.target.value;
                  edit({ ...draft, limits });
                }}
              />
            </label>
          ))}
        </div>
        <button>Save profile</button>
        {draft.id && (
          <button
            type="button"
            onClick={async () => {
              if (confirm('Delete this budget profile?')) {
                await save(profiles.filter((p) => p.id !== draft.id));
                edit(fresh);
              }
            }}
          >
            Delete profile
          </button>
        )}
      </form>
      <nav>
        <select
          aria-label="Recording for budget"
          value={target}
          onChange={(e) => {
            pick(e.target.value);
            result([]);
          }}
        >
          <option value="">Choose recording</option>
          {history.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
        <button
          disabled={!target}
          onClick={async () => {
            try {
              result(evaluate(await (await repository()).load(target), draft));
            } catch {
              fail('Unable to load recording.');
            }
          }}
        >
          Check recording
        </button>
        {error}
      </nav>
      <Checks values={values} />
    </details>
  );
}
