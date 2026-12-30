# Network Lens

A local Chrome DevTools recorder for completed HTTP and HTTPS requests. Phase 1 helps you inspect status codes, transfer sizes and timing data for one inspected tab.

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

No backend, telemetry, storage, host access or content scripts. Only allowlisted metadata enters the recording. Headers, cookies, bodies, URL credentials, queries and fragments are omitted. Hostnames and paths remain visible and may themselves contain sensitive identifiers. Avoid capturing sites that embed secrets in paths.

- Closing DevTools discards the session. Memory grows until clear. Only completed HTTP(S) events delivered by Chrome are included. Missing start times prevent exact boundary checks.
- Size means Chrome's reported transfer size. HAR response body size is shown separately. A dash means unavailable. Totals sum known transfers and report missing counts. Average duration excludes unavailable values. HTTP errors cover 400 through 599.
- The list shows 200 rows per page. The default view follows the newest page. Active filters and sorting recompute on batched updates, which may cost more on large sessions.
- Automated tests use synthetic inputs. Verify live Chrome integration with the steps above.

## Roadmap

For Phase 2, benchmark the three fixture sizes and validate timing coverage before adding a waterfall. Later phases can explore diagnostics, session comparisons and dependency graphs.
