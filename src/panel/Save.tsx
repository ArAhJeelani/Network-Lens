import { useEffect, useMemo, useRef, useState } from 'react';
import type { Row } from '../analysis/types';
import type { Report } from '../analysis/engine';
import { blank, type Meta, type Notes } from '../comparison/types';
import { snapshot, notes } from '../storage/serialization';
import { repository, message } from '../storage/database';
import { size, duration } from '../core/view';
import type { Input, Output } from '../storage/prepare.worker';
export type Draft = {
  rows: readonly Row[];
  report: Report | undefined;
  start: number | null;
  end: number | null;
};
export function Save({
  draft,
  edit,
  close,
}: {
  draft?: Draft;
  edit?: Meta;
  close: (saved: boolean) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [data, set] = useState<Notes>(edit ?? blank),
    [strict, harden] = useState(edit?.strict ?? false),
    [error, fail] = useState(''),
    [busy, wait] = useState(false);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const worker = useRef<Worker | null>(null);
  const [part, show] = useState<{ meta: Meta; rows: readonly Row[] }>(),
    [offset, page] = useState(0);
  const large = draft && draft.rows.length >= 5000;
  const local = useMemo(
    () =>
      draft && !large
        ? snapshot(draft.rows, blank, strict, draft.report, draft.start, draft.end)
        : undefined,
    [draft, strict, large],
  );
  const preview = local ?? part;
  useEffect(() => {
    if (!draft || !large) return;
    show(undefined);
    page(0);
    fail('');
    const job = new Worker(new URL('../storage/prepare.worker.ts', import.meta.url), {
      type: 'module',
    });
    worker.current = job;
    let timer: ReturnType<typeof setTimeout>;
    function send(i: number) {
      const end = i + 2000;
      job.postMessage({ kind: 'rows', rows: draft!.rows.slice(i, end) } satisfies Input);
      if (end < draft!.rows.length) timer = setTimeout(() => send(end), 0);
      else
        job.postMessage({
          kind: 'prepare',
          strict,
          start: draft!.start,
          end: draft!.end,
          report: draft!.report
            ? { total: draft!.report.total, findings: draft!.report.findings }
            : undefined,
        } satisfies Input);
    }
    job.onerror = () => {
      wait(false);
      fail('Unable to prepare snapshot. Close and retry.');
    };
    job.onmessage = ({ data }: MessageEvent<Output>) => {
      if ('saved' in data) close(true);
      else if ('error' in data) {
        fail(data.error);
        wait(false);
      } else show(data);
    };
    send(0);
    return () => {
      clearTimeout(timer);
      job.terminate();
      worker.current = null;
    };
  }, [draft, large, strict]);
  const safe = notes(data);
  async function save() {
    wait(true);
    try {
      if (worker.current) {
        worker.current.postMessage({ kind: 'save', notes: safe } satisfies Input);
        return;
      }
      const db = await repository();
      if (edit) await db.edit(edit.id, safe);
      else if (local) await db.save({ ...local, meta: { ...local.meta, ...safe } });
      close(true);
    } catch (e) {
      fail(message(e));
      wait(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      aria-label="Recording metadata"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close(false);
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <header>
          <strong>{edit ? 'Edit session' : 'Save recording'}</strong>
          <button type="button" disabled={busy} onClick={() => close(false)}>
            Cancel
          </button>
        </header>
        <p>Use non-sensitive labels. Conditions are entered manually.</p>
        <div className="fields">
          {(Object.keys(blank) as (keyof Notes)[]).map((k) => (
            <label key={k}>
              {k === 'name'
                ? 'Session name'
                : k === 'baseline'
                  ? 'Mark as baseline'
                  : k === 'tags'
                    ? 'Tags (comma separated)'
                    : k}
              {k === 'baseline' || k === 'pinned' ? (
                <input
                  type="checkbox"
                  checked={data[k]}
                  onChange={(e) => set({ ...data, [k]: e.target.checked })}
                />
              ) : (
                <input
                  required={k === 'name'}
                  maxLength={500}
                  value={data[k]}
                  onChange={(e) => set({ ...data, [k]: e.target.value })}
                />
              )}
            </label>
          ))}
        </div>
        {Object.keys(blank).some((k) => data[k as keyof Notes] !== safe[k as keyof Notes]) && (
          <p>Saved labels · {Object.values(safe).filter(Boolean).join(' · ')}</p>
        )}
        {preview && (
          <>
            <label>
              <input
                type="checkbox"
                disabled={busy}
                checked={strict}
                onChange={(e) => harden(e.target.checked)}
              />{' '}
              Extra redaction for long numbers and shorter identifiers
            </label>
            <section>
              {preview.meta.count} requests · {size(preview.meta.bytes)} known ·{' '}
              {preview.meta.missing} unknown · P95 {duration(preview.meta.p95)} ·{' '}
              {preview.meta.errors} HTTP errors
            </section>
            <details>
              <summary>Preview saved URLs and measurements</summary>
              <Preview
                rows={preview.rows}
                remote={
                  large
                    ? {
                        offset,
                        total: preview.meta.count,
                        move: (i: number) => {
                          page(i);
                          worker.current?.postMessage({ kind: 'page', page: i } satisfies Input);
                        },
                      }
                    : undefined
                }
              />
            </details>
            <p>
              Query values, fragments and credentials are omitted. Check paths and domains before
              saving.
            </p>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <button className="start" disabled={busy || !safe.name || (!edit && !preview)}>
          {busy ? 'Saving…' : !edit && !preview ? 'Preparing…' : 'Save'}
        </button>
      </form>
    </dialog>
  );
}
function Preview({
  rows,
  remote,
}: {
  rows: readonly Row[];
  remote: { offset: number; total: number; move: (i: number) => void } | undefined;
}) {
  const [local, set] = useState(0);
  const page = remote?.offset ?? local,
    go = remote?.move ?? set;
  return (
    <>
      <button type="button" disabled={!page} onClick={() => go(page - 1)}>
        Previous
      </button>
      <button
        type="button"
        disabled={(page + 1) * 25 >= (remote?.total ?? rows.length)}
        onClick={() => go(page + 1)}
      >
        Next
      </button>
      {(remote ? rows : rows.slice(page * 25, page * 25 + 25)).map((r) => (
        <p key={r.id}>
          {r.method} {r.url} · {r.status} · {size(r.transferSize)} · {duration(r.duration)}
        </p>
      ))}
    </>
  );
}
