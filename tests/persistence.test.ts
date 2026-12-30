import 'fake-indexeddb/auto';
import { it, expect, beforeEach, afterEach } from 'vitest';
import { openDatabase, Repository, expired, message } from '../src/storage/database';
import { snapshot, redact, textSafe } from '../src/storage/serialization';
import { blank } from '../src/comparison/types';
import { row } from './scenarios';
import { analyze } from '../src/analysis/engine';
const create = () => snapshot([row(0)], { ...blank, name: 'Before' });
let db: IDBDatabase, repo: Repository;
beforeEach(async () => {
  db = await openDatabase(crypto.randomUUID());
  repo = new Repository(db);
});
afterEach(() => db.close());
it('stores indexed metadata without rows', async () => {
  await repo.save(create());
  const list = await repo.list();
  expect(list).toHaveLength(1);
  expect(list[0]).not.toHaveProperty('rows');
});
it('reads a complete recording', async () => {
  const s = create();
  await repo.save(s);
  expect(await repo.load(s.meta.id)).toEqual(s);
});
it('persists an empty session', async () => {
  const s = snapshot([], blank);
  await repo.save(s);
  expect((await repo.load(s.meta.id)).rows).toEqual([]);
});
it('isolates ongoing recording changes', () => {
  const r = [row(0)];
  const s = snapshot(r, blank);
  r.push(row(1));
  r[0] = row(2);
  expect(s.rows).toHaveLength(1);
  expect(s.rows[0]?.startedAt).toBe(0);
});
it('edits notes and tags without rewriting evidence', async () => {
  const s = create();
  await repo.save(s);
  await repo.edit(s.meta.id, { name: 'After', tags: 'test', description: 'change' });
  expect(await repo.load(s.meta.id)).toMatchObject({
    meta: { name: 'After', tags: 'test', description: 'change' },
    rows: s.rows,
  });
});
it('keeps unrelated sessions unchanged', async () => {
  const a = create(),
    b = create();
  await repo.save(a);
  await repo.save(b);
  await repo.edit(a.meta.id, { baseline: true });
  expect(await repo.load(b.meta.id)).toEqual(b);
});
it('supports removing baseline designation', async () => {
  const a = create();
  await repo.save(a);
  await repo.edit(a.meta.id, { baseline: true });
  await repo.edit(a.meta.id, { baseline: false });
  expect((await repo.list())[0]?.baseline).toBe(false);
});
it('deletes records with metadata', async () => {
  const a = create();
  await repo.save(a);
  await repo.remove([a.meta.id]);
  expect(await repo.list()).toEqual([]);
  await expect(repo.load(a.meta.id)).rejects.toThrow();
  await repo.save(a);
});
it('clears history independently of profiles', async () => {
  await repo.profiles([{ name: 'Web', id: 'a', enabled: false, limits: { count: 2 } }]);
  await repo.save(create());
  await repo.clear();
  expect(await repo.list()).toEqual([]);
  expect((await repo.settings()).profiles[0]?.limits.count).toBe(2);
});
it('rolls back metadata on records failure', async () => {
  const s = create();
  db.transaction('records', 'readwrite').objectStore('records').add({}, s.meta.id);
  await expect(repo.save(s)).rejects.toThrow();
  expect(await repo.list()).toEqual([]);
});
it('preserves original on duplicate key', async () => {
  const s = create();
  await repo.save(s);
  await expect(repo.save(s)).rejects.toThrow();
  expect(await repo.load(s.meta.id)).toEqual(s);
});
it('upgrades v1 without losing metadata', async () => {
  const name = crypto.randomUUID();
  await new Promise<void>((resolve) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => {
      const m = req.result.createObjectStore('sessions', { keyPath: 'id' });
      m.createIndex('created', 'created');
      m.add(create().meta);
      req.result.createObjectStore('records');
    };
    req.onsuccess = () => {
      req.result.close();
      resolve();
    };
  });
  const upgraded = await openDatabase(name);
  expect(upgraded.version).toBe(2);
  expect(await new Repository(upgraded).list()).toHaveLength(1);
  expect(upgraded.objectStoreNames.contains('settings')).toBe(true);
  upgraded.close();
});
it('surfaces quota failures', () =>
  expect(message(new DOMException('full', 'QuotaExceededError'))).toContain('full'));
it('defaults to manual deletion', async () => expect((await repo.settings()).days).toBe(0));
it('respects pinned and baseline exceptions', async () => {
  for (const flags of [{ pinned: true }, { baseline: true }, {}]) {
    const s = create();
    Object.assign(s.meta, flags, { created: 1 });
    await repo.save(s);
  }
  await repo.retain(7);
  expect(await repo.list()).toHaveLength(2);
});
it.each([7, 30, 90])('expires after %i days', (days) => {
  const m = create().meta;
  expect(expired(m, days, m.created + days * 86400000)).toBe(false);
  expect(expired(m, days, m.created + days * 86400000 + 1)).toBe(true);
});
it('does not expire on unrecognized policy', () =>
  expect(expired({ ...create().meta, created: 0 }, 1)).toBe(false));
it.each([
  'a%40example.test',
  'aa@bb.org',
  '19b3fd1d-dbc2-4784-b222-7658ecfc3b58',
  'ABCsfdfGRY456HJlnuNNkUbzRTNJ',
  '%ZZ',
  'sk_abcdef123456',
])('masks %s', (path) => expect(redact('/api/' + path)).toBe('/api/[redacted]'));
it('optional numeric redaction', () => {
  expect(redact('/v2/12345')).toBe('/v2/12345');
  expect(redact('/v2/12345', true)).toBe('/v2/[redacted]');
});
it('masks password paths', () => expect(redact('/password/value')).not.toContain('value'));
it('masks sensitive labels', () =>
  expect(textSafe('Authorization: Bearer value')).toBe('[redacted]'));
it('allowlists persisted fields', () => {
  const raw = {
    ...row(0),
    identity: 'private',
    navigation: 'private',
    url: 'https://u:private@test.example/ok?query=private#private',
    headers: ['private'],
    body: 'private',
  };
  expect(JSON.stringify(snapshot([raw], blank))).not.toContain('private');
});
it('retains duplicate evidence through anonymous groups', () => {
  const rows = [row(0), row(1)];
  const s = snapshot(rows, blank, false, analyze(rows));
  expect(s.meta.diagnostics?.Duplicate).toBe(1);
  expect(s.rows[0]).not.toHaveProperty('identity');
  expect(analyze(s.rows).byCategory.get('Duplicate')).toHaveLength(1);
});
it('omits stale diagnostics', () =>
  expect(snapshot([row(0)], blank, false, analyze([])).signals).toBeNull());
