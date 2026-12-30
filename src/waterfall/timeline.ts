import type { Row, Finding } from '../analysis/types';
import { matches } from '../core/view';
export const height = 28;
export function virtual(count: number, offset: number, pixels: number, pad = 5) {
  const total = count * height;
  const top = Math.max(0, Math.min(offset, total - pixels));
  const first = Math.floor(top / height),
    end = Math.min(count, Math.ceil((top + pixels) / height));
  return {
    first,
    last: end - 1,
    visible: end - first,
    from: Math.max(0, first - pad),
    to: Math.min(count, end + pad),
    total,
    top,
  };
}
export type View = { start: number; span: number };
export function fit(span: number): View {
  return { start: 0, span: Math.max(1, span) };
}
export function pan(v: View, ms: number, total: number) {
  return { ...v, start: Math.max(0, Math.min(total - v.span, v.start + ms)) };
}
export function zoom(v: View, factor: number, anchor: number, total: number) {
  if (!Number.isFinite(factor) || factor <= 0) return v;
  const span = Math.max(0.1, Math.min(total, v.span / factor));
  return pan({ span, start: v.start }, (v.span - span) * Math.min(1, Math.max(0, anchor)), total);
}
export function interval(ms: number) {
  const base = 10 ** Math.floor(Math.log10(ms));
  return base * ([1, 2, 2.5, 5, 10].find((x) => x * base >= ms) ?? 10);
}
export function geometry(r: Row, origin: number, v: View, width: number) {
  if (r.startedAt === null) return null;
  const scale = width / v.span;
  return {
    x: (r.startedAt - origin - v.start) * scale,
    width: r.duration === null ? null : r.duration * scale,
  };
}
export function hit(x: number, g: ReturnType<typeof geometry>) {
  return !!g && x >= g.x - 2 && x <= g.x + Math.max(2, g.width ?? 0) + 2;
}
export function place(x: number, width: number, bound: number) {
  return Math.max(0, Math.min(x + 12, bound - width - 4));
}
export function lookup(findings: readonly Finding[]) {
  const map = new Map<string, Finding[]>();
  for (const f of findings)
    for (const id of f.requestIds) {
      const list = map.get(id);
      if (list) list.push(f);
      else map.set(id, [f]);
    }
  return map;
}
export const empty = {
  query: '',
  method: '',
  status: '',
  domain: '',
  type: '',
  ms: '',
  bytes: '',
  category: '',
  only: false,
};
export function accepts(r: Row, f: typeof empty, issues: Finding[] | undefined) {
  return (
    matches(r, f.query, f.method, f.status) &&
    (!f.domain || r.hostname.includes(f.domain.toLowerCase())) &&
    (!f.type || r.resourceType === f.type) &&
    (!f.ms || (r.duration !== null && r.duration >= +f.ms)) &&
    (!f.bytes || (r.transferSize !== null && r.transferSize >= +f.bytes)) &&
    (!f.only || !!issues?.length) &&
    (!f.category || !!issues?.some((x) => x.category === f.category))
  );
}
const time = (r: Row) => r.startedAt ?? Infinity;
// One index per append-only session. Sort the new suffix and merge only the overlapping tail.
export class Timeline {
  rows: Row[] = [];
  origin = Infinity;
  end = -Infinity;
  methods = new Set<string>();
  types = new Set<string>();
  update(input: readonly Row[]) {
    const batch = input.slice(this.rows.length).sort((a, b) => time(a) - time(b));
    if (!batch.length) return;
    for (const r of batch) {
      if (r.method) this.methods.add(r.method);
      if (r.resourceType) this.types.add(r.resourceType);
      if (r.startedAt !== null) {
        this.origin = Math.min(this.origin, r.startedAt);
        this.end = Math.max(this.end, r.startedAt + (r.duration ?? 0));
      }
    }
    let i = this.rows.length - 1,
      j = batch.length - 1,
      k = input.length - 1;
    while (j >= 0)
      this.rows[k--] =
        i >= 0 && time(this.rows[i]!) > time(batch[j]!) ? this.rows[i--]! : batch[j--]!;
  }
  get span() {
    return Math.max(1, this.end - this.origin);
  }
}
