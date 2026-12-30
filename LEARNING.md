# Follow a request through Network Lens

## From a browser to a server

When you open a page, the browser may look up a server address using DNS, connect, negotiate encryption for HTTPS and send an HTTP request. A request asks for something using a method and a URL. For example, `GET /logo.png` asks for an image. The server might respond with status 200 and image bytes or 404 if the file is missing. A page can trigger many more requests for scripts, styles and data. Connections can be reused, so individual requests may have no new DNS or connection measurement.

## How Chrome finds our code

An extension is a small program Chrome loads to add browser features. Manifest V3 is the configuration format used in public/manifest.json. It declares the extension name, icons and DevTools entry page. We need no extra permissions because Chrome supplies the inspected tab's network events within DevTools.

A panel is a tab inside the developer tools. Chrome opens devtools.html, which runs src/devtools/devtools.ts. The call to `chrome.devtools.panels.create` registers Network Lens. Opening the panel loads panel.html. Its root element gives React a place to draw the interface.

## A single event

HAR stands for HTTP Archive. Think of an entry as a structured description of one request and response. Chrome provides an entry when a request finishes. A small example looks like this.

```ts
const entry = {
  request: { method: 'GET', url: 'https://example.test/logo.png?v=2#top' },
  response: { status: 200, bodySize: 512, _transferSize: 700 },
  time: 40,
  timings: { dns: -1, wait: 0 },
};
```

1. In src/panel/main.tsx, a listener is a function we give to Chrome with `addListener`. Chrome calls it later for each completion. Returning a function that calls `removeListener` with the same listener lets us unsubscribe precisely.
2. In src/core/capture.ts, `Capture.start()` remembers the current time and subscribes once. It ignores known earlier starts. Each subscription has a version number so a callback from an old recording interval cannot append after a restart.
3. In src/core/normalize.ts, `normalize(entry)` builds a new object. It keeps only the origin and pathname, giving `https://example.test/logo.png`. It assigns a UUID so two identical requests still have separate identities. The example gives 40 ms duration, 512 body bytes and 700 transferred bytes. DNS becomes null because -1 means unavailable. Waiting stays zero because zero is a real measurement. Connect already includes SSL time.
4. In src/core/types.ts, the Entry interface describes the input fields we read. NetworkRequest describes the resulting row. An interface is a contract TypeScript checks while building. With `duration: number | null`, code must handle missing durations before arithmetic. Runtime checks in normalize still matter because interfaces disappear when compiled.
5. Capture appends one row and calls `add` from src/core/view.ts to update totals. A timer groups arrivals over 80 ms so React can redraw several rows together. Stop detaches the listener, cancels the timer and displays pending changes. Clear replaces the list and totals and advances the time boundary.
6. In src/panel/App.tsx, React keeps one engine for the mounted panel. A notification triggers another render. Search and dropdowns use `matches`, sortable columns use `compare`, and only one page of rows becomes HTML. The size and duration helpers in view.ts supply readable units. Selecting a row passes it to src/panel/Details.tsx. The CSS in src/panel/styles.css controls spacing, sticky headings and the narrow layout.

## Try a change safely

Read tests/fixtures.ts and tests/core.test.ts. Change the example fixture's wait time from 0 to 3 and run `npm test`. Find the expectation that detects your change, then restore the fixture. tests/panel.test.tsx checks rendered HTML and tests/manifest.test.ts checks the manifest. None of these needs a real browsing session.

vite.config.ts tells Vite to build both HTML files and Vitest to use worker threads. tsconfig.json sets strict checks for the project. tsconfig.core.json checks the core again without Chrome or Node type declarations. This separation lets you test the recorder by passing it a fake listener instead of opening DevTools.
