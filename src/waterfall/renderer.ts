import type { Phase } from '../core/types';
import type { Row } from '../analysis/types';
import { geometry, height, interval, type View } from './timeline';
export const colors = {
  blocked: '#9698a5',
  dns: '#b69ee8',
  connect: '#75a9eb',
  ssl: '#da97bd',
  send: '#f6c674',
  wait: '#6ac3a4',
  receive: '#64c7e3',
  unknown: '#515864',
};
type Part = { phase: keyof typeof colors; start: number; length: number };
export function segments(row: Row) {
  const parts: Part[] = [];
  const total = row.duration;
  if (total === null || total <= 0) return parts;
  let left = 0,
    right = total;
  const t = row.timings;
  const valid = (n: number | null): n is number => n !== null && Number.isFinite(n) && n >= 0;
  const order: Phase[] = ['blocked', 'dns', 'connect', 'send', 'wait', 'receive'];
  const sum = order.reduce((s, p) => s + (valid(t[p]) ? t[p] : 0), 0);
  if (sum > total + 0.000001) return [{ phase: 'unknown', start: 0, length: total } as Part];
  function push(phase: Phase, start: number, length: number) {
    if (phase === 'connect' && valid(t.ssl) && t.ssl <= length) {
      if (length > t.ssl) parts.push({ phase, start, length: length - t.ssl });
      if (t.ssl) parts.push({ phase: 'ssl', start: start + length - t.ssl, length: t.ssl });
    } else if (length) parts.push({ phase, start, length });
  }
  // Anchor contiguous phases at either edge. Leave uncertain interior positions unresolved.
  for (const p of order.slice(0, 4)) {
    const n = t[p];
    if (!valid(n)) break;
    push(p, left, n);
    left += n;
  }
  for (const p of ['receive', 'wait'] as const) {
    const n = t[p];
    if (!valid(n)) break;
    right -= n;
    push(p, right, n);
  }
  if (right > left) parts.push({ phase: 'unknown', start: left, length: right - left });
  return parts.sort((a, b) => a.start - b.start);
}
export function draw(
  canvas: HTMLCanvasElement,
  rows: Row[],
  origin: number,
  v: View,
  width: number,
  h: number,
  offset: number,
  dpr: number,
  selected?: string,
) {
  const w = Math.round(width * dpr),
    pixels = Math.round(h * dpr);
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== pixels) canvas.height = pixels;
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, h);
  ctx.font = '11px Consolas, monospace';
  const step = interval((v.span * 100) / width);
  const first = Math.ceil(v.start / step);
  for (let i = 0; i <= width / 90 + 1; i++) {
    const ms = (first + i) * step,
      x = Math.round(((ms - v.start) * width) / v.span);
    if (x > width) break;
    ctx.fillStyle = '#35383f';
    ctx.fillRect(x, 0, 1, h);
    ctx.fillStyle = '#bfc6d3';
    ctx.fillText(
      ms >= 1000 && step >= 10 ? +(ms / 1000).toFixed(3) + ' s' : +ms.toFixed(5) + ' ms',
      x + 5,
      18,
    );
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, height, width, h - height);
  ctx.clip();
  rows.forEach((r, i) => {
    const y = height + i * height + offset;
    if (y + height < height || y >= h) return;
    ctx.fillStyle = r.id === selected ? '#668dcc40' : '#ffffff0d';
    ctx.fillRect(0, r.id === selected ? y : y + height - 1, width, r.id === selected ? height : 1);
    const g = geometry(r, origin, v, width);
    if (!g) {
      ctx.fillStyle = '#9299a4';
      ctx.fillText('Start unavailable', 6, y + 18);
      return;
    }
    if (g.x > width || g.x + (g.width ?? 0) < 0) return;
    if (g.width === null) {
      ctx.fillStyle = '#ccc';
      ctx.fillText('?', Math.min(width - 9, g.x), y + 18);
      return;
    }
    if (g.width < 2) {
      ctx.fillStyle = '#a9c4df';
      ctx.fillRect(Math.min(g.x, width - 2), y + 7, 2, 14);
      return;
    }
    for (const part of segments(r)) {
      const x = g.x + (part.start * width) / v.span,
        end = x + (part.length * width) / v.span;
      if (end <= 0 || x >= width) continue;
      ctx.fillStyle = colors[part.phase];
      ctx.fillRect(Math.max(x, 0), y + 7, Math.min(width, end) - Math.max(0, x), 14);
    }
  });
  ctx.restore();
}
