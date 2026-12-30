import { phases, type NetworkRequest } from '../core/types';
import { duration, size } from '../core/view';
export function Details({
  row: r,
  close,
  children,
}: {
  children?: React.ReactNode;
  row: NetworkRequest;
  close: () => void;
}) {
  const fields = {
    URL: r.url,
    Hostname: r.hostname,
    Path: r.pathname,
    Method: r.method,
    Status: r.status,
    'Resource type': r.resourceType,
    'MIME type': r.mimeType,
    'Request ID': r.id,
    Started: r.startedAt === null ? null : new Date(r.startedAt).toISOString(),
    'Cache evidence': r.cached ? 'Reported' : '—',
    'Network failure': r.networkFailure ? 'Reported' : '—',
    Decoded: size(r.decodedSize ?? null),
    'Response body': size(r.bodySize),
    Transferred: size(r.transferSize),
    Duration: duration(r.duration),
  };
  return (
    <aside>
      <header>
        <strong>Request details</strong>
        <button onClick={close}>Close</button>
      </header>
      {children}
      <dl>
        {Object.entries(fields).map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v ?? '—'}</dd>
          </div>
        ))}
      </dl>
      <strong>Timings</strong>
      <dl>
        {phases.map((k) => (
          <div key={k}>
            <dt>
              {({ dns: 'DNS', ssl: 'SSL', connect: 'Connect incl. SSL' } as Record<string, string>)[
                k
              ] ?? k}
            </dt>
            <dd>{duration(r.timings[k])}</dd>
          </div>
        ))}
      </dl>
    </aside>
  );
}
