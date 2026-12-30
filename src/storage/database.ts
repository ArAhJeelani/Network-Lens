import type { Meta, Notes, Session, Profile } from '../comparison/types';
import { notes, textSafe } from './serialization';
export function expired(m: Meta, days: number, now = Date.now()) {
  return (
    [7, 30, 90].includes(days) && !m.pinned && !m.baseline && m.created < now - days * 86400000
  );
}
export function message(e: unknown) {
  return e instanceof Error && e.name === 'QuotaExceededError'
    ? 'Local storage is full. Free space and retry.'
    : 'Could not access saved data. Check browser storage or reload. Live capture remains available.';
}
export function openDatabase(name = 'NetworkLens') {
  return new Promise<IDBDatabase>((resolve, reject) => {
    let blocked = false;
    const req = indexedDB.open(name, 2);
    req.onupgradeneeded = (e) => {
      const db = req.result;
      if (e.oldVersion < 1) {
        db.createObjectStore('sessions', { keyPath: 'id' }).createIndex('created', 'created');
        db.createObjectStore('records');
      }
      if (e.oldVersion < 2) db.createObjectStore('settings');
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => {
      blocked = true;
      reject(Error('Close other panels'));
    };
    req.onsuccess = () => {
      const db = req.result;
      if (blocked) {
        db.close();
        return;
      }
      db.onversionchange = () => db.close();
      resolve(db);
    };
  });
}
function read<T>(r: IDBRequest): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
function write(db: IDBDatabase, action: (tx: IDBTransaction) => void) {
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(['sessions', 'records', 'settings'], 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? Error('Write aborted'));
    try {
      action(tx);
    } catch (e) {
      tx.abort();
      reject(e);
    }
  });
}
function erase(tx: IDBTransaction, id: string) {
  tx.objectStore('sessions').delete(id);
  tx.objectStore('records').delete(id);
}
export class Repository {
  constructor(private db: IDBDatabase) {}
  list() {
    return read<Meta[]>(
      this.db.transaction('sessions').objectStore('sessions').index('created').getAll(),
    ).then((a) => a.reverse());
  }
  save(s: Session) {
    return write(this.db, (tx) => {
      tx.objectStore('sessions').add(s.meta);
      tx.objectStore('records').add({ rows: s.rows, signals: s.signals }, s.meta.id);
    });
  }
  async load(id: string): Promise<Session> {
    const tx = this.db.transaction(['sessions', 'records']);
    const [meta, data] = await Promise.all([
      read<Meta>(tx.objectStore('sessions').get(id)),
      read<Omit<Session, 'meta'>>(tx.objectStore('records').get(id)),
    ]);
    if (!meta || !data) throw Error('Recording unavailable');
    return { meta, ...data };
  }
  edit(id: string, patch: Partial<Notes>) {
    return write(this.db, (tx) => {
      const store = tx.objectStore('sessions'),
        request = store.get(id);
      request.onsuccess = () => {
        if (!request.result) {
          tx.abort();
          return;
        }
        store.put({ ...request.result, ...notes({ ...request.result, ...patch }) });
      };
    });
  }
  remove(ids: string[]) {
    return write(this.db, (tx) => {
      for (const id of ids) erase(tx, id);
    });
  }
  clear() {
    return write(this.db, (tx) => {
      tx.objectStore('sessions').clear();
      tx.objectStore('records').clear();
    });
  }
  async settings() {
    const store = this.db.transaction('settings').objectStore('settings');
    const [days, profiles] = await Promise.all([
      read<number>(store.get('days')),
      read<Profile[]>(store.get('profiles')),
    ]);
    return { days: days ?? 0, profiles: profiles ?? [] };
  }
  profiles(values: Profile[]) {
    return write(this.db, (tx) => {
      tx.objectStore('settings').put(
        values.map((p) => ({ ...p, name: textSafe(p.name) })),
        'profiles',
      );
    });
  }
  retain(days?: number) {
    return write(this.db, (tx) => {
      const settings = tx.objectStore('settings');
      if (days !== undefined) settings.put(days, 'days');
      const req = settings.get('days');
      req.onsuccess = () => {
        if (!req.result) return;
        const cursor = tx.objectStore('sessions').index('created').openCursor();
        cursor.onsuccess = () => {
          const c = cursor.result;
          if (!c) return;
          if (expired(c.value, req.result)) erase(tx, c.value.id);
          c.continue();
        };
      };
    });
  }
}
let connection: Promise<Repository> | undefined;
export function repository() {
  return (connection ??= openDatabase()
    .then((db) => new Repository(db))
    .catch((e) => {
      connection = undefined;
      throw e;
    }));
}
