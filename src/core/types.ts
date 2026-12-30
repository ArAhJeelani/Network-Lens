export const phases = ['blocked', 'dns', 'connect', 'ssl', 'send', 'wait', 'receive'] as const;
export type Phase = (typeof phases)[number];
export interface NetworkRequest {
  readonly id: string;
  readonly url: string;
  readonly hostname: string;
  readonly pathname: string;
  readonly method: string | null;
  readonly status: number | null;
  readonly mimeType: string | null;
  readonly resourceType: string | null;
  readonly startedAt: number | null;
  readonly duration: number | null;
  readonly bodySize: number | null;
  readonly transferSize: number | null;
  readonly timings: Readonly<Record<Phase, number | null>>;
}
// Only the subset consumed at the capture boundary.
export interface Entry {
  request?: { url?: string; method?: string };
  response?: {
    status?: number;
    bodySize?: number;
    _transferSize?: number;
    content?: { mimeType?: string };
  };
  startedDateTime?: string;
  time?: number;
  _resourceType?: string;
  timings?: Partial<Record<Phase, number>>;
}
