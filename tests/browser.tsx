import { storageBench } from './storageBench';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { scenario } from './scenarios';
import { analyze } from '../src/analysis/engine';
import { percentile } from '../src/analysis/statistics';
import { Waterfall } from '../src/panel/Waterfall';
import { App } from '../src/panel/App';
import { runAnalysis } from '../src/performance/run';
import '../src/panel/styles.css';
const root = createRoot(document.getElementById('root')!);
const frame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));
const wait = async () => {
  await frame();
  await frame();
};
const element = (s: string) => document.querySelector<HTMLElement>(s)!;
const click = (label: string) =>
  Array.from(document.querySelectorAll('button'))
    .find((b) => b.textContent === label || b.ariaLabel === label)!
    .click();
const noop = () => {};
const stats = (a: number[]) =>
  [0.5, 0.95].map(
    (p) =>
      +percentile(
        a.sort((x, y) => x - y),
        p,
      )!.toFixed(2),
  );
async function benchmark(n: number, visual = false) {
  const rows = scenario(n);
  const send: number[] = [];
  const sync: number[] = [],
    worker: number[] = [],
    engine: number[] = [],
    overhead: number[] = [];
  let report = analyze(rows);
  const controller = new AbortController();
  if (!visual) await runAnalysis(rows, controller.signal);
  for (let i = 0; !visual && i < 21; i++) {
    sync.push(analyze(rows).elapsed);
    const start = performance.now();
    const job = runAnalysis(rows, controller.signal);
    send.push(performance.now() - start);
    report = await job;
    const elapsed = performance.now() - start;
    worker.push(elapsed);
    engine.push(report.elapsed);
    overhead.push(elapsed - report.elapsed);
  }
  const result: Record<string, unknown> = {
    n,
    ...(visual
      ? {}
      : {
          post: stats(send),
          sync: stats(sync),
          dispatch: stats(worker),
          engine: stats(engine),
          overhead: stats(overhead),
        }),
  };
  await wait();
  const long: number[] = [];
  const observer = new PerformanceObserver((l) =>
    long.push(...l.getEntries().map((x) => x.duration)),
  );
  observer.observe({ type: 'longtask' });
  let key = 0,
    withReport = false;
  function render() {
    root.render(
      <main>
        <Waterfall
          key={key}
          rows={rows}
          scope={undefined}
          report={withReport ? report : undefined}
          clearScope={noop}
          inspect={noop}
          finding={noop}
        />
      </main>,
    );
  }
  async function sample(name: string, fn: (i: number) => void, prepare?: () => void) {
    const samples: number[] = [];
    for (let i = 0; i < (name === 'incremental' ? 64 : 24); i++) {
      if (prepare) {
        flushSync(prepare);
        await wait();
      }
      const t = performance.now();
      flushSync(() => fn(i));
      await wait();
      if (i >= 3) samples.push(performance.now() - t);
    }
    result[name] = stats(samples);
  }
  await sample('initial', () => {
    key++;
    render();
  });
  const scroller = element('.scroll');
  const input = document.querySelector<HTMLInputElement>('.waterfall input')!;
  function filter(value: string) {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }
  await sample(
    'apply',
    () => filter('/img/'),
    () => filter(''),
  );
  await sample(
    'clear',
    () => filter(''),
    () => filter('/img/'),
  );
  await sample('select', (i) =>
    document.querySelectorAll<HTMLButtonElement>('button.meta')[i % 4]!.click(),
  );
  click('Close');
  await wait();
  await sample('zoom', (i) => click(i % 2 ? 'Zoom out' : 'Zoom in'));
  click('Zoom in');
  await wait();
  await sample('pan', (i) =>
    scroller.dispatchEvent(
      new KeyboardEvent('keydown', { key: i % 2 ? 'ArrowLeft' : 'ArrowRight', bubbles: true }),
    ),
  );
  click('Fit');
  await wait();
  await sample('scroll', (i) => {
    scroller.scrollTop = (i % 20) * 84;
  });
  const times: number[] = [];
  for (let i = 0; i < 91; i++) {
    scroller.scrollTop = i * 12;
    times.push(await frame());
  }
  const gaps = times.slice(1).map((t, i) => t - times[i]!);
  result.frames = stats(gaps);
  result.delayed = gaps.filter((x) => x > 25).length;
  result.fps = Math.round(90000 / (times[90]! - times[0]!));
  await sample(
    'overlay',
    () => click('Overlays'),
    () => {
      if (
        element('[aria-pressed].meta') &&
        Array.from(document.querySelectorAll('button')).find((b) => b.textContent === 'Overlays')
          ?.ariaPressed === 'true'
      )
        click('Overlays');
    },
  );
  withReport = true;
  flushSync(render);
  await wait();
  await sample(
    'indexedOverlay',
    () => click('Overlays'),
    () => click('Overlays'),
  );
  click('Live follow');
  await wait();
  await sample('incremental', (i) => {
    const last = rows.at(-1)!;
    rows.push({ ...last, startedAt: last.startedAt! + 50, id: 'new' + i });
    render();
  });
  result.rendered = document.querySelectorAll('button.meta').length;
  result.long = long.length;
  result.maxTask = Math.max(0, ...long);
  result.heapMB = Math.round(
    ((performance as Performance & { memory?: { usedJSHeapSize: number } }).memory
      ?.usedJSHeapSize ?? 0) / 1048576,
  );
  observer.disconnect();
  if (Number(result.rendered) > 50 || !result.rendered) throw Error('Virtualization failed');
  return result;
}
function app(variant = false, count = 120) {
  let send: Parameters<React.ComponentProps<typeof App>['listen']>[0] | undefined;
  flushSync(() =>
    root.render(
      <App
        listen={(receive) => {
          send = receive;
          return () => {
            send = undefined;
          };
        }}
      />,
    ),
  );
  flushSync(() => click('Start recording'));
  const t = Date.now() + 10;
  for (let i = 0; i < count; i++) {
    const names = [
      'index.html',
      'app.js',
      'theme.css',
      'products',
      'hero.webp',
      'cart',
      'inter.woff2',
      'inventory',
      'reviews',
      'avatar.png',
    ];
    const k = i % 10;
    const duration = (100 + ((i * 117) % 650)) * (variant ? (k === 1 ? 2 : k === 3 ? 0.4 : 1) : 1);
    send!({
      request: { url: 'https://shop.test/' + names[k] + '?key=private', method: 'GET' },
      response: {
        status: k === 7 ? 503 : 200,
        _transferSize: 20000 + i + (variant && k === 4 ? 50000 : 0),
      },
      navigation: 'sample',
      startedDateTime: new Date(t + i * 24).toISOString(),
      _resourceType: [
        'document',
        'script',
        'stylesheet',
        'fetch',
        'image',
        'xhr',
        'font',
        'fetch',
        'fetch',
        'image',
      ][k]!,
      time: duration,
      timings: {
        blocked: 5,
        dns: 10,
        connect: 30,
        ssl: 15,
        send: 5,
        wait: duration - 80,
        receive: 30,
      },
    });
  }
  click('Stop recording');
}
Object.assign(window, { benchmark, app, storageBench: (n: number) => storageBench(n, root) });
