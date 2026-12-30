import type { Entry, NetworkRequest, Phase } from './types';
function metric(n?: number) {
  return n !== undefined && Number.isFinite(n) && n >= 0 ? n : null;
}
function bytes(n?: number) {
  return Number.isSafeInteger(n) ? metric(n) : null;
}

export function sanitize(raw: string) {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    return { url: u.origin + u.pathname, hostname: u.hostname, pathname: u.pathname };
  } catch {
    return null;
  }
}

export function normalize(e: Entry): NetworkRequest | null {
  const address = sanitize(e.request?.url ?? '');
  if (!address) return null;
  const r = e.response;
  const status = r?.status;
  const timing = (key: Phase) => metric(e.timings?.[key]);
  const stamp = e.startedDateTime ?? '';
  // Date.parse truncates ISO fractions after milliseconds.
  const fraction = /T\d\d:\d\d:\d\d\.\d{3}(\d+)/.exec(stamp)?.[1];
  const start = Date.parse(stamp) + (fraction ? Number('0.' + fraction) : 0);
  const token = (s?: string) => (s && /^[\w.+-]+$/.test(s) ? s : null);
  const mime = r?.content?.mimeType?.split(';')[0]?.trim();
  return {
    ...address,
    queryHidden: e.request?.url?.split('#')[0]?.includes('?') ?? false,
    decodedSize: bytes(r?.content?.size),
    cached: !!e._fromCache || status === 304,
    networkFailure: !!r?._error,
    id: crypto.randomUUID(),
    method: token(e.request?.method),
    status: status && Number.isInteger(status) && status >= 100 && status <= 599 ? status : null,
    resourceType: token(e._resourceType),
    mimeType: mime && /^[\w.+-]+\/[\w.+-]+$/.test(mime) ? mime : null,
    startedAt: Number.isFinite(start) ? start : null,
    duration: metric(e.time),
    bodySize: bytes(r?.bodySize),
    transferSize: bytes(r?._transferSize),
    timings: {
      blocked: timing('blocked'),
      dns: timing('dns'),
      connect: timing('connect'),
      ssl: timing('ssl'),
      send: timing('send'),
      wait: timing('wait'),
      receive: timing('receive'),
    },
  };
}
