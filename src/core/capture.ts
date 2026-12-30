import type { Entry, NetworkRequest } from './types';
import { normalize } from './normalize';
import { add, summary } from './view';
type Listen = (receive: (entry: Entry) => void) => () => void;
export class Capture {
  private rows: NetworkRequest[] = [];
  private stats = summary();
  private since = 0;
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
    const version = ++this.version;
    this.detach = this.listen((entry) => {
      if (version !== this.version) return;
      const row = normalize(entry);
      if (!row || (row.startedAt !== null && row.startedAt < this.since)) return;
      this.rows.push(row);
      add(this.stats, row);
      if (this.timer === undefined) this.timer = setTimeout(() => this.publish(), 80);
    });
    this.publish();
  }
  stop() {
    if (!this.detach) return;
    ++this.version;
    this.detach();
    delete this.detach;
    this.publish();
  }
  clear() {
    this.since = Date.now();
    this.rows = [];
    this.stats = summary();
    this.publish();
  }
}
