import type { Row } from '../src/analysis/types';
import { normalize } from '../src/core/normalize';
const base = normalize({
  request: { url: 'https://shop.test/api/products', method: 'GET' },
  response: {
    status: 200,
    _transferSize: 14000,
    content: { mimeType: 'application/json', size: 32000 },
  },
  time: 120,
  _resourceType: 'fetch',
  timings: { wait: 80, receive: 25 },
})!;
export function row(i: number, patch: Partial<Row> = {}): Row {
  return {
    ...base,
    id: String(i),
    startedAt: i * 20,
    navigation: 'page',
    identity: 'first',
    ...patch,
  };
}
export function scenario(n: number, seed = 73) {
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  return Array.from({ length: n }, (_, i) => {
    const k = Math.floor(random() * 80),
      image = k % 4 === 0,
      path = image ? '/img/' + k + '.webp' : '/api/products/' + k;
    const status = random() < 0.05 ? 503 : 200;
    const transferSize = Math.floor(random() * (image ? 650000 : 75000));
    const duration = Math.floor(30 + random() ** 5 * 1700);
    return row(i, {
      startedAt: Math.floor(i / 10) * 400 + Math.floor(random() * 300),
      navigation: String(Math.floor(i / 500)),
      identity: String(k % 3),
      pathname: path,
      url: 'https://shop.test' + path,
      status,
      transferSize,
      decodedSize: (transferSize * 1.2) | 0,
      duration,
      timings: { ...base.timings, wait: duration * 0.7, receive: duration * 0.25 },
      resourceType: image ? 'image' : 'fetch',
      mimeType: image ? 'image/webp' : 'application/json',
    });
  });
}
export const sites = {
  healthy: [
    row(0),
    row(1, {
      url: 'https://shop.test/main.css',
      pathname: '/main.css',
      resourceType: 'stylesheet',
      mimeType: 'text/css',
    }),
  ],
  repeated: [row(0), row(1), row(2)],
  images: [
    row(1, {
      resourceType: 'image',
      mimeType: 'image/jpeg',
      transferSize: 840000,
      decodedSize: 840000,
      url: 'https://shop.test/banner.jpg',
      pathname: '/banner.jpg',
    }),
  ],
  slow: [row(1, { duration: 3200, timings: { ...base.timings, wait: 3100 } })],
  errors: [404, 401, 500, 503].map((status, i) => row(i, { status })),
  polling: Array.from({ length: 12 }, (_, i) => row(i, { startedAt: i * 400 })),
  mixed: scenario(500),
};
