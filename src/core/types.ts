/**
 * Shared data model. Nothing in src/core may use Chrome APIs
 * (tsconfig.core.json enforces this).
 *
 * Units: all durations are milliseconds, all sizes are bytes, and all
 * timestamps are epoch milliseconds. `null` means "not applicable" or
 * "not reported", never zero.
 */

export const PHASES = ['blocked', 'dns', 'connect', 'ssl', 'send', 'wait', 'receive'] as const;
export type Phase = (typeof PHASES)[number];

/**
 * HAR timings, with -1 converted to null. As in HAR, `connect` already
 * includes `ssl`, so never add the two together.
 */
export type Timings = Readonly<Record<Phase, number | null>>;

export type ResourceType =
  | 'document' | 'stylesheet' | 'script' | 'image' | 'font' | 'media'
  | 'fetch' | 'xhr' | 'websocket' | 'preflight' | 'other';

export type CacheStatus =
  | 'network' | 'memory' | 'disk' | 'revalidated' | 'service-worker' | 'unknown';

export interface Header {
  readonly name: string;
  readonly value: string;
}

export interface Initiator {
  /** For example 'parser', 'script', or 'other'. */
  readonly type: string;
  readonly url: string | null;
  readonly line: number | null;
}

export interface NetworkRequest {
  readonly id: string;
  /** The PageLoad this request belongs to. */
  readonly pageId: string;
  readonly url: string;
  readonly method: string;
  /** 0 when no response was received. */
  readonly status: number;
  readonly statusText: string;
  /** Network error such as net::ERR_FAILED. */
  readonly error: string | null;
  readonly resourceType: ResourceType;
  readonly mimeType: string;
  readonly startedAt: number;
  readonly duration: number;
  readonly timings: Timings;
  /** Bytes over the wire, including headers. */
  readonly transferSize: number | null;
  /** Decoded body size. */
  readonly contentSize: number | null;
  readonly cache: CacheStatus;
  readonly initiator: Initiator | null;
  readonly redirectUrl: string | null;
  readonly requestHeaders: readonly Header[];
  readonly responseHeaders: readonly Header[];
  /** In-memory only, for duplicate detection. The body is never kept. */
  readonly bodyHash: string | null;
}

/** One navigation. A recording can contain several. */
export interface PageLoad {
  readonly id: string;
  readonly url: string;
  readonly startedAt: number;
  readonly domContentLoaded: number | null;
  /** Time to the load event. */
  readonly load: number | null;
}

export interface Recording {
  readonly pages: readonly PageLoad[];
  readonly requests: readonly NetworkRequest[];
}

export type Severity = 'critical' | 'warning' | 'info';

export type RuleId =
  | 'duplicate-request' | 'slow-api' | 'oversized-payload' | 'missing-compression'
  | 'weak-caching' | 'failed-request' | 'redirect-chain';

export interface Evidence {
  readonly label: string;
  readonly value: string;
}

export interface Issue {
  readonly id: string;
  readonly rule: RuleId;
  readonly severity: Severity;
  /** 'possible' covers cases such as polling and retries. */
  readonly confidence: 'confirmed' | 'possible';
  readonly title: string;
  readonly requestIds: readonly string[];
  readonly evidence: readonly Evidence[];
  readonly suggestion: string;
  /** Present only when the captured data supports the figure. */
  readonly savings: { readonly bytes?: number; readonly ms?: number } | null;
}

export interface Thresholds {
  readonly slowApiWarningMs: number;
  readonly slowApiCriticalMs: number;
  readonly maxApiBytes: number;
  readonly maxImageBytes: number;
  readonly maxScriptBytes: number;
  readonly minCompressibleBytes: number;
}

/** Every detection rule has this shape and must be pure. */
export type Rule = (recording: Recording, thresholds: Thresholds) => Issue[];

/** A request that is safe to write to disk: redacted and without a body hash. */
export type StoredRequest = Omit<NetworkRequest, 'bodyHash'>;

/** One saved recording. A comparison side is one or more of these. */
export interface SavedSession {
  readonly schemaVersion: 1;
  readonly id: string;
  readonly name: string;
  readonly url: string;
  readonly createdAt: number;
  readonly note: string | null;
  readonly pages: readonly PageLoad[];
  readonly requests: readonly StoredRequest[];
  /** Stored because duplicates cannot be recomputed without body hashes. */
  readonly issues: readonly Issue[];
}

export interface MetricDelta {
  readonly baseline: number | null;
  readonly candidate: number | null;
  readonly absolute: number | null;
  /** null when the baseline is zero or missing. */
  readonly percent: number | null;
}

export interface RequestMatch {
  /** Method plus normalized URL. */
  readonly key: string;
  readonly change: 'added' | 'removed' | 'faster' | 'slower' | 'unchanged';
  readonly duration: MetricDelta;
}

export interface Comparison {
  readonly baselineIds: readonly string[];
  readonly candidateIds: readonly string[];
  readonly totalRequests: MetricDelta;
  readonly transferSize: MetricDelta;
  readonly loadTime: MetricDelta;
  readonly slowestApi: MetricDelta;
  readonly issueCount: MetricDelta;
  readonly requests: readonly RequestMatch[];
  readonly warnings: readonly ('single-run' | 'different-url' | 'different-cache')[];
}
