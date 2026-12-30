import type { Entry, NetworkRequest } from './types';
import { normalize } from './normalize';
import { add, summary } from './view';
type Listen = (receive: (entry: Entry) => void) => () => void;
export class Capture {
  private key?: Promise<CryptoKey>;
  private identities = new WeakMap<NetworkRequest, Promise<string | undefined>>();
  async snapshot() {
    const rows = this.rows.slice();
    return Promise.all(
      rows.map(async (row) => {
        const identity = await this.identities.get(row);
        return identity ? { ...row, identity } : row;
      }),
    );
  }
  private rows: NetworkRequest[] = [];
  private stats = summary();
  private since = 0;
  started: number | null = null;
  stopped: number | null = null;
  private detach?: () => void;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private version = 0;
  constructor(
    private listen: Listen,
    private notify: () => void,
  ) {}
  get requests(): readonly NetworkRequest[] {
    return this.rows;
  }
  get totals() {
    return this.stats;
  }
  get recording() {
    return !!this.detach;
  }
  private publish() {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.notify();
  }
  start() {
    if (this.recording) return;
    this.since = Date.now();
    this.started ??= this.since;
    this.stopped = null;
    const version = ++this.version;
    this.detach = this.listen((entry) => {
      if (version !== this.version) return;
      const normalized = normalize(entry);
      const row =
        normalized && entry.navigation
          ? { ...normalized, navigation: entry.navigation }
          : normalized;
      if (!row || (row.startedAt !== null && row.startedAt < this.since)) return;
      if (
        entry.navigation &&
        (row.method === 'GET' || row.method === 'HEAD') &&
        row.status === 200
      ) {
        const url = new URL(entry.request!.url!);
        if (!url.username && !url.password) {
          this.key ??= crypto.subtle.generateKey({ name: 'HMAC', hash: 'SHA-256' }, false, [
            'sign',
          ]);
          const data = new TextEncoder().encode(
            entry.navigation + ' ' + url.origin + url.pathname + url.search,
          );
          this.identities.set(
            row,
            this.key
              .then((key) => {
                const signature = crypto.subtle.sign('HMAC', key, data);
                data.fill(0);
                return signature;
              })
              .then((buf) => Array.from(new Uint8Array(buf)).join('.'))
              .catch(() => undefined),
          );
        }
      }
      this.rows.push(row);
      add(this.stats, row);
      if (this.timer === undefined) this.timer = setTimeout(() => this.publish(), 80);
    });
    this.publish();
  }
  stop() {
    if (!this.detach) return;
    ++this.version;
    this.stopped = Date.now();
    this.detach();
    delete this.detach;
    this.publish();
  }
  clear() {
    this.since = Date.now();
    this.started = this.recording ? this.since : null;
    this.stopped = null;
    delete this.key;
    this.rows = [];
    this.stats = summary();
    this.publish();
  }
}
