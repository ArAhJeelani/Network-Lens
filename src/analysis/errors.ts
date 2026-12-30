import { endpoint, group, finding, type Detector } from './types';
const advice: Record<number, [string, string]> = {
  400: ['Bad Request', 'Check parameter formats and required fields.'],
  401: ['Unauthorized', 'Check whether a sign-in challenge is expected.'],
  403: ['Forbidden', 'Confirm access policy and account permissions.'],
  404: ['Not Found', 'Check routes and whether an optional resource is absent by design.'],
  408: ['Request Timeout', 'Check connection quality and timeout settings.'],
  409: ['Conflict', 'Check concurrent updates and version checks.'],
  429: ['Too Many Requests', 'Review rate limits, retry delays and backoff.'],
  500: ['Internal Server Error', 'Correlate the request time with server logs.'],
  502: ['Bad Gateway', 'Check proxy configuration and upstream responses.'],
  503: ['Service Unavailable', 'Check maintenance, capacity and retry policy.'],
  504: ['Gateway Timeout', 'Check upstream timing and gateway limits.'],
};
export const errors: Detector = (rows, config) => {
  const out = [];
  for (const list of group(
    rows.filter((r) => (r.status ?? 0) >= 400 || (r.status === null && r.networkFailure)),
    (r) => r.status + ' ' + endpoint(r),
  ).values()) {
    const r = list[0]!,
      s = r.status;
    const [label, recommendation] =
      s === null
        ? ['Network failure', 'Check connectivity, cancellation and browser blocking.']
        : (advice[s] ?? [
            s >= 500 ? 'Server error' : 'Client error',
            'Review the endpoint contract and request context.',
          ]);
    out.push(
      finding(list, {
        category: s === null ? 'Network' : 'HTTP',
        title: (s ?? '') + ' ' + label + ' · ' + endpoint(r),
        recommendation,
        severity:
          s && s >= 500 && list.length >= config.criticalServerErrors
            ? 'Critical'
            : !s || s >= 500 || s === 429
              ? 'High'
              : s === 401 || s === 404
                ? 'Low'
                : 'Medium',
        confidence: 'High',
        explanation: !s
          ? 'Chrome reported a failure without an HTTP status.'
          : s === 429
            ? 'The service reported rate limiting.'
            : s >= 500
              ? 'Server error response. Check the service and intermediaries.'
              : 'Client error response. This may be an expected application flow.',
        rule: s ? 'HTTP ' + s : 'Explicit failure marker',
        measured: { status: s, occurrences: list.length },
      }),
    );
  }
  return out;
};
