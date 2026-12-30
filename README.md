# Network Lens

A local Chrome DevTools recorder for completed HTTP and HTTPS requests. Inspect one tab and run local diagnostics on demand.

## Install and build

Use Node.js 26 and npm 11 (the versions used during development) and Chrome 110 or later. From the repository root run

```sh
npm ci
npm run build
```

Open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked** and select the generated **dist** directory containing manifest.json. Close and reopen DevTools if it was already open.

## Record and manually verify

1. Open a regular website and press F12. Select **Network Lens** in DevTools, checking the overflow menu if necessary. Confirm the panel starts idle.
2. Click **Start recording**, reload the page and interact with it. Completed requests should appear across reloads. Activity in a separate tab should leave the count unchanged when the inspected page is idle.
3. Select a row. Check the method, sanitized URL, sizes and timings against Chrome's Network panel. Try a URL with a harmless query and fragment and check that neither appears. Avoid real secrets in test URLs.
4. Search by domain or path, combine method and status filters, then try a nonexistent path. The summary always covers the whole session. Click Size, Duration or Status to cycle descending, ascending and arrival order. Unknown values sort last.
5. Choose **Stop recording** and reload. The count should stay fixed. Start again and reload to append. **Clear** resets requests, filters and totals while retaining the recording state.
6. Resize DevTools. The table scrolls horizontally in narrow panels and details move below it.

## Development

| Command            | Purpose                                                                        |
| ------------------ | ------------------------------------------------------------------------------ |
| npm run dev        | Rebuild dist on changes. Reload the extension and reopen DevTools after edits. |
| npm run typecheck  | Check the app and the isolated core in strict mode                             |
| npm run lint       | Run ESLint                                                                     |
| npm run format     | Apply Prettier                                                                 |
| npm test           | Run Vitest once                                                                |
| npm run test:watch | Rerun affected tests                                                           |
| npm run build      | Type-check and generate the production extension                               |

## Architecture

- `public/` holds the permission-free MV3 manifest and icons. Vite builds devtools.html and panel.html as separate entries.
- `src/devtools/` registers the panel. The panel's main.tsx connects the inspected window's onRequestFinished event to Capture.
- `src/core/` defines the data model, sanitizes HAR entries, manages one in-memory session and supplies formatting, summary and query functions. It compiles without Chrome types.
- `src/panel/` renders the toolbar, session totals, request list and details in React.
- `tests/` contains synthetic fixtures and tests. Use `dataset(100)`, `dataset(1000)` or `dataset(10000)` from tests/fixtures.ts in tests only. These sizes are inputs, not performance measurements.
- `scripts/test.mjs` normalizes the Windows working directory before starting Vitest.

See [LEARNING.md](LEARNING.md) for a guided walkthrough.

## Privacy and limitations

No backend, telemetry, host access or content scripts. IndexedDB keeps explicitly saved sessions and local settings. Only allowlisted metadata enters the recording. Headers, cookies, bodies, URL credentials, queries and fragments are omitted. Hostnames and paths remain visible and may themselves contain sensitive identifiers. Avoid capturing sites that embed secrets in paths.

- Closing DevTools discards unsaved live data. Memory grows until clear. Only completed HTTP(S) events delivered by Chrome are included. Missing start times prevent exact boundary checks.
- Size means Chrome's reported transfer size. HAR response body size is shown separately. A dash means unavailable. Totals sum known transfers and report missing counts. Average duration excludes unavailable values. HTTP errors cover 400 through 599.
- The list shows 200 rows per page. The default view follows the newest page. Active filters and sorting recompute on batched updates, which may cost more on large sessions.
- Automated tests use synthetic inputs. Verify live Chrome integration with the steps above.

## Phase 2 diagnostics

1. Record traffic and click **Analyze Session**. This takes a snapshot of the whole recording regardless of table filters. You can keep recording. New completions mark the report outdated. Run the action again to refresh it.
2. In **Diagnostics**, filter by severity or category. Open a finding for measurements, its rule, and a suggested investigation. High priority means Critical or High. Potential duplicates counts repeats beyond the first request. A request can have several findings. The summary describes the entire snapshot.
3. Choose **View affected requests** to inspect the original rows, then **Remove affected filter** to restore the list. **Clear** discards the report, recording and identity key.
4. To verify manually, try an endpoint that returns 404 twice and check for one grouped HTTP finding. Try two successful uncached GETs with the same query and one with a different query during one navigation. Only matching requests should be duplicate candidates. Reload and verify that the prior page remains separate.

### Engine and configuration

The entry point is `src/analysis/engine.ts`. Call it with normalized rows with unique IDs. It copies and orders rows once for the time-based detectors and returns ranked findings, Maps by severity and category, statistics and timings. The analysis directory imports no React, DOM or extension APIs. Grouped statistics use the original rows once per metric. Success means 2xx, failures include HTTP errors and explicit network failures, and 304 and informational statuses fall under other. Top lists contain up to ten rows. Endpoints include method, origin and path.

```ts
import { analyze } from './src/analysis/engine';
import { defaults } from './src/analysis/config';

const report = analyze(rows, {
  ...defaults,
  duplicateMs: 2500,
  sizes: { ...defaults.sizes, Image: 400000 },
});
```

Edit defaults in config.ts and rebuild to change the extension. Use ascending duration thresholds and positive sample counts. Thresholds are inclusive except for the statistical upper fence.

- Duplicates require GET or HEAD, status 200, matching navigation, identity, endpoint, MIME and resource type, a known start and no known cache reuse or zero transfer. Groups start at the first eligible request and span at most 5 seconds. Only fully measured groups receive conditional estimates for repeats. No estimates are added across detectors.
- Capture signs the URL including the query with a non-exportable temporary HMAC key. The comparison tag includes a navigation token. Raw queries and credentials never enter stored rows. Credentials disable matching. Requests spanning navigation changes may be skipped. Restarting capture also separates groups. Different headers, intentional refreshes and changing server state can still cause false positives.
- Latency uses 500, 1,000 and 3,000 ms thresholds plus an upper fence of Q3 + 1.5 times IQR for at least 12 comparable samples with positive IQR. Recognized event streams, multipart replacement streams and WebSockets are excluded. Long polling may remain.
- Size uses decimal KB for JS 250, CSS 100, images 500, fonts 150, JSON/API 500, HTML 200 and other 1,000. Transfer and decoded content are separate. Cached decoded bytes can warrant review without new network cost. The UI formats binary units. MIME and resource labels are heuristics.
- Frequency merges overlapping bursts of 5 in 2 s, 10 in 5 s or 30 in 30 s. Four or more starts at mean intervals of at least 100 ms with gaps within 10% of the mean suggest polling. Pagination can trigger frequency checks. Only evidence of a failure converts a missing status into a network finding. Three repeated matching 5xx responses default to Critical.
- Ranking uses severity, confidence, affected count (occurrence frequency), known transfer bytes, maximum duration and stable finding ID, in that order. Larger measured values rank first, unavailable values last. Confidence concerns the observed pattern. Recommendations are hypotheses.

Run `npm run benchmark` for seeded measurements at 100 to 50,000 rows. See [BENCHMARKS.md](BENCHMARKS.md) for methodology and results. The panel runs diagnostics for 5,000 or more rows in a local worker.

## Phase 3 · Waterfall

Record in DevTools and switch to **Waterfall**. Each line represents a completed request. All bars share one time origin, the earliest known start across all recorded navigations. Timing overlap shows concurrency. It cannot establish a dependency.

- **Fit** tracks the full recording. **Reset** also returns to the first row. Zoom using + and −, or Ctrl/Command + wheel over the chart. Drag horizontally, Shift + wheel or use the left/right keys to pan. Manual movement pauses live follow. Live follow tracks the latest rows and right edge at the current scale.
- Focus the chart and use up/down to inspect rows, Escape to close details and Home to fit. Labels are keyboard buttons with text descriptions. Hover a bar for timing details. Open **View in Requests** to isolate its ID. The request details in Requests also link back to Waterfall.
- Search sanitized URLs. Expand **Filters** for method, status class, domain substring, resource type, minimum milliseconds, minimum transferred bytes, category and findings only. Clear filters also removes any scope inherited from a finding. Timing and scale use the full recording even while filtering.
- Run **Analyze Session**, then open a finding in Waterfall or enable overlays. Letters indicate category and color indicates the highest ranked severity. An outdated report covers only the earlier snapshot. Analyze again to include newer requests.
- Gray spans have unresolved phase positions. TLS is included in connection time and is drawn separately only where it fits. Tiny measured intervals use a two-pixel marker. A question mark means no duration. Rows without timestamps are listed last without a timeline position. See details for exact available metadata.

### Rendering and verification

The pure timeline helpers in src/waterfall provide bounds, filtering, zoom, virtualization and indexed associations. The renderer uses a viewport-sized Canvas 2D backing store scaled for device pixel ratio. React draws only nearby label buttons and controls. No chart library is needed. Capture still batches notifications. The time index sorts new arrivals and merges them into the overlapping suffix. Switching away unmounts the chart and resets local zoom and filters. Analysis runs only on demand. A dedicated local module worker handles large snapshots, including cancellation on clear, restart and unmount. No worker or synthetic data is loaded from an external origin.

After installing dependencies and Google Chrome, run these from the root.

```sh
npm test
npm run build
npm run benchmark
npm run benchmark:browser -- --check
npm run benchmark:browser
```

The browser suite uses Playwright Core and installed Chrome, bundles its own synthetic entry with Vite and fulfills requests from local build files. It does not install the extension or access a live site. The check command skips timing loops. Both browser commands refresh the [wide](screenshots/waterfall-1280.png), [narrow](screenshots/waterfall-420.png) and [short](screenshots/waterfall-1160.png) screenshots. Synthetic fixtures are excluded from dist. See [ACTIONS.md](ACTIONS.md) for manual work and [BENCHMARKS.md](BENCHMARKS.md) for measurement limits.
