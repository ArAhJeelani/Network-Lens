import { normalize } from '../src/core/normalize';
export function fixture(i = 0) {
  return {
    startedDateTime: new Date(1700000000000 + i).toISOString(),
    time: i + 10,
    request: {
      method: i % 2 ? 'POST' : 'GET',
      url: 'https://user:secret@example.test/item/' + i + '?key=secret#secret',
    },
    response: {
      status: i % 5 ? 200 : 404,
      _transferSize: 100 + i,
      bodySize: 80,
      content: { mimeType: 'text/plain; charset=utf-8' },
    },
    _resourceType: 'fetch',
    timings: { dns: -1, connect: 5, ssl: 2, wait: 0, receive: 4 },
  };
}
export function dataset(count: 100 | 1000 | 10000) {
  return Array.from({ length: count }, (_, i) => normalize(fixture(i))!);
}
