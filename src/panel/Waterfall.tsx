import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { categories, type Finding, type Row } from '../analysis/types';
import type { Report } from '../analysis/engine';
import { duration, size } from '../core/view';
import { Details } from './Details';
import {
  Timeline,
  accepts,
  empty,
  fit,
  geometry,
  height,
  hit,
  lookup,
  pan,
  place,
  virtual,
  zoom,
  type View,
} from '../waterfall/timeline';
import { colors, draw } from '../waterfall/renderer';
import './waterfall.css';

type Props = {
  alignment?: React.MutableRefObject<View | undefined> | undefined;
  rows: readonly Row[];
  report: Report | undefined;
  scope: Set<string> | undefined;
  clearScope: () => void;
  inspect: (ids: string[]) => void;
  finding: (id: string) => void;
};
function description(r: Row, origin: number) {
  return [
    r.method,
    r.status,
    r.resourceType,
    r.url,
    'Start ' + duration(r.startedAt === null ? null : r.startedAt - origin),
    'Duration ' + duration(r.duration),
    size(r.transferSize),
    ...Object.entries(r.timings)
      .filter(([, n]) => n !== null)
      .map(([k, n]) => k + ' ' + duration(n)),
  ].join(' · ');
}
export function Waterfall({ alignment, rows, report, scope, clearScope, inspect, finding }: Props) {
  const index = useMemo(() => new Timeline(), [rows]);
  index.update(rows);
  const issues = useMemo(() => lookup(report?.findings ?? []), [report]);
  const [filters, set] = useState(empty),
    [more, expand] = useState(false),
    [overlay, mark] = useState(true),
    [follow, track] = useState(false);
  const list = useMemo(
    () =>
      filters === empty && !scope
        ? index.rows
        : index.rows.filter(
            (r) => (!scope || scope.has(r.id)) && accepts(r, filters, issues.get(r.id)),
          ),
    [index, rows.length, filters, issues, scope],
  );
  const [selected, select] = useState<Row>(),
    [tip, hover] = useState<{ row: Row; x: number; y: number }>();
  const [manual, move] = useState<View | undefined>(() =>
      alignment?.current && Number.isFinite(index.origin)
        ? {
            span: Math.min(index.span, alignment.current.span),
            start: index.origin + alignment.current.start,
          }
        : undefined,
    ),
    [top, scroll] = useState(0);
  const [dims, resize] = useState({ width: 1, h: 28, left: 1, dpr: 1 });
  const { width, h, left, dpr } = dims;
  const canvas = useRef<HTMLCanvasElement>(null),
    pane = useRef<HTMLDivElement>(null),
    label = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; v: View; moved: boolean } | null>(null);
  const total = index.span,
    origin = index.origin;
  const v = manual ? pan({ ...manual, start: manual.start - origin }, 0, total) : fit(total);
  if (follow) v.start = Math.max(0, total - v.span);
  const range = virtual(list.length, follow ? Infinity : top, Math.max(0, h - height));
  const visible = list.slice(range.from, range.to);
  function change(next: View) {
    if (!Number.isFinite(origin)) return;
    if (follow) scroll(range.top);
    track(false);
    if (alignment) alignment.current = next;
    hover(undefined);
    move({ ...next, start: next.start + origin });
  }
  useLayoutEffect(() => {
    const el = pane.current!;
    const measure = () => {
      const left = label.current!.offsetWidth;
      resize({
        width: Math.max(1, el.clientWidth - left),
        h: el.clientHeight + height,
        left,
        dpr: window.devicePixelRatio,
      });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    observer.observe(label.current!);
    measure();
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);
  useLayoutEffect(() => {
    const el = pane.current!;
    const wheel = (e: WheelEvent) => {
      const x = e.clientX - el.getBoundingClientRect().left - left;
      if (x < 0) return;
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        change(zoom(v, e.deltaY < 0 ? 1.3 : 1 / 1.3, x / width, total));
      } else if (e.shiftKey || e.deltaX) {
        e.preventDefault();
        change(pan(v, ((e.deltaX || e.deltaY) * v.span) / width, total));
      }
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [left, width, v.start, v.span, total, origin]);
  useLayoutEffect(() => {
    if (follow) {
      const el = pane.current!;
      el.scrollTop = range.top;
    }
  }, [follow, range.top]);
  useLayoutEffect(() => {
    const paint = () =>
      draw(
        canvas.current!,
        visible,
        origin,
        v,
        width,
        h,
        range.from * height - range.top,
        dpr,
        selected?.id,
      );
    // Paint in the same commit as the HTML labels during scrolling.
    if (follow || top !== 0) {
      paint();
      return;
    }
    const frame = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(frame);
  }, [
    width,
    h,
    dpr,
    follow,
    top,
    origin,
    v.start,
    v.span,
    list,
    list.length,
    selected,
    rows.length,
  ]);
  function resetFilters() {
    hover(undefined);
    set(empty);
    clearScope();
    select(undefined);
    pane.current!.scrollTop = 0;
  }
  function update(patch: Partial<typeof empty>) {
    hover(undefined);
    set({ ...filters, ...patch });
    select(undefined);
    pane.current!.scrollTop = 0;
    track(false);
  }
  function point(e: React.PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left - left,
      y = e.clientY - rect.top;
    const row = list[Math.floor((y + e.currentTarget.scrollTop) / height)];
    return { x, row: x >= 0 && row && hit(x, geometry(row, origin, v, width)) ? row : undefined };
  }
  function keyboard(e: React.KeyboardEvent) {
    const key = e.key;
    hover(undefined);
    if (key === 'ArrowLeft' || key === 'ArrowRight')
      change(pan(v, v.span * (key === 'ArrowLeft' ? -0.2 : 0.2), total));
    else if (key === '+' || key === '-' || key === '=')
      change(zoom(v, key === '-' ? 0.5 : 2, 0.5, total));
    else if (key === 'Escape') select(undefined);
    else if (key === 'Home') {
      move(undefined);
      if (alignment) alignment.current = undefined;
      track(false);
    } else if ((key === 'ArrowDown' || key === 'ArrowUp') && list.length) {
      const i = selected ? list.indexOf(selected) : range.first - 1;
      const next = Math.min(list.length - 1, Math.max(0, i + (key === 'ArrowDown' ? 1 : -1)));
      select(list[next]);
      track(false);
      const el = pane.current!;
      if (next * height < el.scrollTop) el.scrollTop = next * height;
      if ((next + 1) * height > el.scrollTop + el.clientHeight)
        el.scrollTop = (next + 1) * height - el.clientHeight;
    } else return;
    e.preventDefault();
  }
  const start = selected?.startedAt == null ? null : selected.startedAt - origin;
  return (
    <div className="waterfall">
      <nav>
        <input
          type="search"
          aria-label="Search waterfall"
          placeholder="Search URL"
          value={filters.query}
          onChange={(e) => update({ query: e.target.value })}
        />
        <button aria-expanded={more} onClick={() => expand(!more)}>
          Filters
        </button>
        <button onClick={resetFilters}>Clear filters</button>
        <button aria-label="Zoom out" onClick={() => change(zoom(v, 0.5, 0.5, total))}>
          −
        </button>
        <button aria-label="Zoom in" onClick={() => change(zoom(v, 2, 0.5, total))}>
          +
        </button>
        <button
          onClick={() => {
            track(false);
            move(undefined);
            if (alignment) alignment.current = undefined;
          }}
        >
          Fit
        </button>
        <button
          onClick={() => {
            track(false);
            move(undefined);
            if (alignment) alignment.current = undefined;
            pane.current!.scrollTop = 0;
          }}
        >
          Reset
        </button>
        <button
          aria-pressed={follow}
          onClick={() => {
            scroll(range.top);
            track(!follow);
          }}
        >
          Live follow
        </button>
        <button aria-pressed={overlay} onClick={() => mark(!overlay)}>
          Overlays
        </button>
        <span>
          {list.length} / {rows.length}
          {scope ? ' · Affected only' : ''}
        </span>
        <span>
          {!report
            ? 'Analyze for findings'
            : report.total !== rows.length
              ? 'Outdated · newer requests unanalyzed'
              : 'Analysis current'}
        </span>
      </nav>
      {more && (
        <nav>
          {(
            [
              ['method', [...index.methods]],
              ['status', ['1xx', '2xx', '3xx', '4xx', '5xx', 'Unknown']],
              ['type', [...index.types]],
              ['category', categories],
            ] as const
          ).map(([k, choices]) => (
            <select
              key={k}
              aria-label={k}
              value={filters[k]}
              onChange={(e) => update({ [k]: e.target.value })}
            >
              <option value="">All · {k}</option>
              {choices.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          ))}
          {(['domain', 'ms', 'bytes'] as const).map((k) => (
            <input
              key={k}
              aria-label={k}
              type={k === 'domain' ? 'text' : 'number'}
              min="0"
              placeholder={k === 'domain' ? 'Domain' : 'Min ' + k}
              value={filters[k]}
              onChange={(e) => update({ [k]: e.target.value })}
            />
          ))}
          <label>
            <input
              type="checkbox"
              checked={filters.only}
              onChange={(e) => update({ only: e.target.checked })}
            />{' '}
            Findings only
          </label>
        </nav>
      )}
      <div className="legend">
        {Object.entries(colors).map(([k, color]) => (
          <span key={k}>
            <i style={{ background: color }} />
            {k === 'ssl' ? 'TLS' : k === 'dns' ? 'DNS' : k}
          </span>
        ))}
        <span>? Duration unavailable</span>
        {overlay && report && <span>D Duplicate · L Latency · S Size · F Frequency · ! Error</span>}
      </div>
      <article>
        <div className="plot">
          <div className="meta" ref={label}>
            <b>Name</b>
            <span>Type</span>
            <span>Status</span>
            <b>Time</b>
          </div>
          <canvas ref={canvas} aria-hidden="true" style={{ left, width, height: h }} />
          <div
            className="scroll"
            ref={pane}
            tabIndex={0}
            role="region"
            aria-label="Request timeline. Arrow keys select or pan. Plus and minus zoom."
            onKeyDown={keyboard}
            onScroll={(e) => {
              const el = e.currentTarget;
              if (!follow || el.scrollTop < range.top - 1) {
                scroll(el.scrollTop);
                track(false);
              }
              hover(undefined);
            }}
            onPointerDown={(e) => {
              if (
                e.button ||
                point(e).x < 0 ||
                e.nativeEvent.offsetX >= e.currentTarget.clientWidth
              )
                return;
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = { x: e.clientX, v, moved: false };
              hover(undefined);
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (d) {
                const dx = d.x - e.clientX;
                if (Math.abs(dx) > 3) d.moved = true;
                if (d.moved) change(pan(d.v, (dx * v.span) / width, total));
                return;
              }
              const { row } = point(e);
              if (row !== tip?.row) hover(row ? { row, x: e.clientX, y: e.clientY } : undefined);
            }}
            onPointerLeave={() => hover(undefined)}
            onPointerCancel={() => {
              drag.current = null;
            }}
            onPointerUp={(e) => {
              if (drag.current && !drag.current.moved) {
                const r = point(e).row;
                if (r) select(r);
              }
              drag.current = null;
              hover(undefined);
            }}
          >
            <div style={{ height: range.total, position: 'relative' }}>
              {visible.map((r, i) => (
                <Label
                  key={r.id}
                  r={r}
                  index={range.from + i}
                  origin={origin}
                  flags={overlay ? issues.get(r.id) : undefined}
                  active={selected === r}
                  select={select}
                />
              ))}
            </div>
          </div>
          {!list.length && (
            <div className="waterEmpty">
              {rows.length ? 'No matching requests' : 'No requests recorded'}
            </div>
          )}
        </div>
        {selected && (
          <Details row={selected} close={() => select(undefined)}>
            <p>
              Start {duration(start)} · End{' '}
              {duration(
                start === null || selected.duration === null ? null : start + selected.duration,
              )}
            </p>
            <button onClick={() => inspect([selected.id])}>View in Requests</button>
            {issues.get(selected.id)?.map((f) => (
              <div key={f.id}>
                <button onClick={() => finding(f.id)}>{f.title}</button>
                <p>{f.recommendation}</p>
              </div>
            ))}
          </Details>
        )}
      </article>
      {tip && (
        <div
          role="tooltip"
          style={{
            left: place(tip.x, 320, window.innerWidth),
            top: place(tip.y, 160, window.innerHeight),
          }}
        >
          {description(tip.row, origin)}
        </div>
      )}
    </div>
  );
}

const Label = memo(function Label({
  r,
  index,
  origin,
  flags,
  active,
  select,
}: {
  r: Row;
  index: number;
  origin: number;
  flags: Finding[] | undefined;
  active: boolean;
  select: (r: Row) => void;
}) {
  return (
    <button
      className="meta"
      style={{ top: index * height }}

      aria-label={description(r, origin) + (flags?.map((f) => f.category).join(' ') ?? '')}
      title={flags?.map((f) => f.title).join('\n') ?? r.url}
      data-level={flags?.[0]?.severity}
      aria-pressed={active}
      onClick={() => select(r)}
    >
      <span>
        {flags && (
          <i className="flag" aria-hidden="true">
            {flags
              .map(
                (f) =>
                  ({
                    Duplicate: 'D',
                    Latency: 'L',
                    Frequency: 'F',
                    Size: 'S',
                    HTTP: '!',
                    Network: '!',
                  })[f.category],
              )
              .join('')}
          </i>
        )}
        {r.pathname.split('/').pop() || r.pathname}
      </span>
      <span>{r.resourceType ?? '—'}</span>
      <span>{r.status ?? '—'}</span>
      <span>{duration(r.duration)}</span>
    </button>
  );
});
