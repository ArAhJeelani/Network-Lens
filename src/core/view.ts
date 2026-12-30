import type { NetworkRequest as Row } from './types';
export function size(n: number | null) {
  if (n === null) return '—';
  const i = Math.min(5, Math.floor(Math.log2(Math.max(1, n)) / 10));
  return Number((n / 1024 ** i).toFixed(2)) + ' ' + ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB'][i];
}
export function duration(n: number | null) {
  if (n === null) return '—';
  if (n > 0 && n < 0.01) return '<0.01 ms';
  return n >= 1000 ? Number((n / 1000).toFixed(2)) + ' s' : Number(n.toFixed(2)) + ' ms';
}
export function isError(status: number | null) {
  return status !== null && status >= 400 && status < 600;
}
export function summary() {
  return {
    count: 0,
    bytes: 0,
    missing: 0,
    errors: 0,
    totalTime: 0,
    timed: 0,
    methods: new Set<string>(),
  };
}
export function add(s: ReturnType<typeof summary>, r: Row) {
  s.count++;
  if (r.method) s.methods.add(r.method);
  if (isError(r.status)) s.errors++;
  if (r.transferSize === null) s.missing++;
  else s.bytes += r.transferSize;
  if (r.duration !== null) {
    s.totalTime += r.duration;
    s.timed++;
  }
}
export function average(s: ReturnType<typeof summary>) {
  return s.timed ? s.totalTime / s.timed : null;
}
export type Sort = { key: 'status' | 'duration' | 'transferSize'; desc: boolean };
export function compare(a: Row, b: Row, { key, desc }: Sort) {
  const x = a[key],
    y = b[key];
  if (x === null || y === null) return Number(x === null) - Number(y === null);
  return desc ? y - x : x - y;
}
export function matches(r: Row, query: string, method: string, status: string) {
  return (
    (!query || r.url.toLowerCase().includes(query.toLowerCase())) &&
    (!method || method === r.method) &&
    (!status || status === (r.status ? String(r.status)[0] + 'xx' : 'Unknown'))
  );
}
