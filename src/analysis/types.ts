import type { NetworkRequest as Row } from '../core/types';
import type { Config } from './config';
export type { Row };
export const levels = ['Critical', 'High', 'Medium', 'Low', 'Informational'] as const;
export const categories = ['Duplicate', 'Latency', 'Size', 'Frequency', 'HTTP', 'Network'] as const;
export const confidence = ['High', 'Medium', 'Low'] as const;
interface Evidence {
  category: (typeof categories)[number];
  severity: (typeof levels)[number];
  confidence: (typeof confidence)[number];
  title: string;
  explanation: string;
  measured: Record<string, string | number | null>;
  recommendation: string;
  rule: string;
}
export interface Finding extends Evidence {
  id: string;
  requestIds: string[];
  count: number;
  transfer: number | null;
  latency: number | null;
  avoidableBytes: number | null;
}
export type Detector = (rows: readonly Row[], config: Config) => Finding[];
export function finding(
  rows: readonly Row[],
  data: Evidence,
  avoidableBytes: number | null = null,
): Finding {
  let transfer: number | null = null,
    latency: number | null = null;
  for (const r of rows) {
    if (r.transferSize !== null) transfer = (transfer ?? 0) + r.transferSize;
    if (r.duration !== null) latency = Math.max(latency ?? 0, r.duration);
  }
  return {
    ...data,
    id: data.category + '-' + rows[0]!.id,
    requestIds: rows.map((r) => r.id),
    count: rows.length,
    transfer,
    latency,
    avoidableBytes,
  };
}
export const endpoint = (r: Row) => (r.method ?? '?') + ' ' + r.url;
export function group<T>(items: readonly T[], key: (item: T) => string) {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item),
      bucket = map.get(k);
    if (bucket) bucket.push(item);
    else map.set(k, [item]);
  }
  return map;
}
