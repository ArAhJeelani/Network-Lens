import { scenario } from './scenarios';
import { snapshot } from '../src/storage/serialization';
import { blank } from '../src/comparison/types';
export function pair(n: number) {
  const rows = scenario(n, 73);
  const base = rows.map((r, i) => ({
    ...r,
    url: i % 23 === 0 ? 'https://shop.test/legacy' : r.url,
  }));
  const next = rows.map((r, i) => {
    const patch = i % 10;
    const url =
      patch === 1
        ? 'https://shop.test/new/' + (i % 300)
        : patch === 2
          ? 'https://shop.test/frequent'
          : patch === 3
            ? 'https://shop.test/9876543210abcdef9876543210abcdef'
            : r.url;
    return {
      ...r,
      url,
      duration:
        patch === 4
          ? r.duration! * 4
          : patch === 5
            ? r.duration! * 0.95
            : patch === 6
              ? r.duration! * 0.3
              : r.duration,
      transferSize: patch === 7 ? null : patch === 8 ? r.transferSize! * 5 : r.transferSize,
    };
  });
  return [
    snapshot(base, { ...blank, name: 'Baseline' }),
    snapshot(next, { ...blank, name: 'Candidate' }),
  ] as const;
}
