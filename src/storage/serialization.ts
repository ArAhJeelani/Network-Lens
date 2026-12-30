import { phases, type NetworkRequest as Row } from '../core/types';
import { durations, percentile } from '../analysis/statistics';
import { defaults } from '../analysis/config';
import type { Report } from '../analysis/engine';
import { blank, type Notes, type Session } from '../comparison/types';
import { isError } from '../core/view';
export const version = '2.0';
function sensitive(value: string, strict: boolean) {
  return (
    /@|[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}|[\w-]{24,}|eyJ[\w-]+\.|[?#=;\\/]|%[a-f\d]{2}/i.test(
      value,
    ) ||
    (strict && /\d{4,}|[\w-]{16,}/.test(value))
  );
}
export function redact(path: string, strict = false) {
  let secret = false;
  return path
    .split('/')
    .map((part) => {
      let decoded: string;
      try {
        decoded = decodeURIComponent(part);
      } catch {
        return '[redacted]';
      }
      const hide =
        secret ||
        sensitive(decoded, strict) ||
        /^(?:sk|ghp|pk|access|token)[_-][\w-]{8,}$/i.test(decoded);
      secret = /^(token|password|reset|magic-link|secret|auth|api-key|invite|bearer)$/i.test(
        decoded,
      );
      return hide ? '[redacted]' : part;
    })
    .join('/');
}
export function textSafe(value: string) {
  const v = value.trim().slice(0, 500);
  if (
    /(?:authorization|cookie|bearer|password|api[_-]?key|secret|token)\b|[:?@#=&]|https?:\/\//i.test(
      v,
    )
  )
    return '[redacted]';
  return v
    .split(/(\s+)/)
    .map((s) => (sensitive(s, false) ? '[redacted]' : s))
    .join('');
}
export function notes(input: Notes) {
  const result = { ...blank };
  for (const key of Object.keys(blank) as (keyof Notes)[]) {
    if (key === 'baseline' || key === 'pinned') result[key] = !!input[key];
    else result[key] = textSafe(input[key]);
  }
  return result;
}
function ordinal(map: Map<string, string>, key: string) {
  if (!map.has(key)) map.set(key, String(map.size + 1));
  return map.get(key)!;
}
export function snapshot(
  rows: readonly Row[],
  input: Notes,
  strict = false,
  report?: Pick<Report, 'total' | 'findings'>,
  start: number | null = null,
  end: number | null = null,
): Session {
  const identities = new Map<string, string>(),
    nav = new Map<string, string>(),
    ids = new Map<string, string>();
  let bytes = 0,
    missing = 0,
    errors = 0;
  const safe = rows.map((r, i): Row => {
    const u = new URL(r.url);
    if (!['http:', 'https:'].includes(u.protocol)) throw Error('Unsupported URL');
    const pathname = redact(u.pathname, strict);
    const id = String(i + 1);
    ids.set(r.id, id);
    if (r.transferSize === null) missing++;
    else bytes += r.transferSize;
    if (isError(r.status)) errors++;
    const timings = {} as Record<(typeof phases)[number], number | null>;
    for (const k of phases) timings[k] = r.timings[k];
    return {
      id,
      url: u.origin + pathname,
      hostname: u.hostname,
      pathname,
      method: r.method,
      status: r.status,
      resourceType: r.resourceType,
      mimeType: r.mimeType,
      startedAt: r.startedAt,
      duration: r.duration,
      bodySize: r.bodySize,
      decodedSize: r.decodedSize ?? null,
      transferSize: r.transferSize,
      timings,
      cached: !!r.cached,
      networkFailure: !!r.networkFailure,
      queryHidden: !!r.queryHidden || !!u.search,
      ...(r.navigation ? { navigation: ordinal(nav, r.navigation) } : {}),
      ...(r.identity ? { repeatClass: +ordinal(identities, r.identity) } : {}),
    };
  });
  const times = durations(safe);
  const site = safe.find((r) => r.resourceType === 'document') ?? safe[0];
  const signals =
    report && report.total === rows.length
      ? report.findings.map((f) => ({
          category: f.category,
          ids: f.requestIds.map((id) => ids.get(id)!),
        }))
      : null;
  const diagnostics: Record<string, number> = {};
  for (const s of signals ?? []) diagnostics[s.category] = (diagnostics[s.category] ?? 0) + 1;
  return {
    rows: safe,
    signals,
    meta: {
      ...notes(input),
      id: crypto.randomUUID(),
      created: Date.now(),
      start,
      end,
      duration: start === null || end === null ? null : Math.max(0, end - start),
      origin: site ? new URL(site.url).origin : '',
      count: safe.length,
      bytes,
      missing,
      errors,
      median: percentile(times, 0.5),
      p95: percentile(times, 0.95),
      schema: 1,
      engine: version,
      config: structuredClone(defaults),
      strict,
      diagnostics: signals ? diagnostics : null,
    },
  };
}
