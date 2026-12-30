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

# Phase 2 · From observations to findings

A recorder says what happened. A diagnostics engine asks which observations deserve investigation. For example, a 404 for an optional icon may be expected. The status is measured. The suggestion to check the route is a hypothesis. In src/analysis/types.ts, Finding keeps the measurements, explanation, confidence, severity, affected IDs and advice together. Config in config.ts holds the knobs you can tune. There is no score or automatic fix.

## What the cost of an algorithm means

Let n be the number of requests. Time complexity describes how work grows as n grows. Space complexity describes how much extra memory is needed. Big O leaves out constant factors. Reading each row once is O(n). Comparing every pair costs n(n−1)/2 checks, or O(n²). For 10,000 rows that is 49,995,000 pairs. Sorting usually costs O(n log n). These estimates assume bounded field lengths and expected constant-time Map operations. Hashing a long string also costs time proportional to its length.

## 1. Finding repeats with a hash map

**Problem and first attempt.** Compare every GET against all previous GETs to find repeats. This is quadratic and matching only the visible URL would confuse different pages of results.

**Improvement.** Think of a Map as labelled buckets. A hash function gives the implementation a place to look for a key. The map still compares keys for equality when hashes collide. The group function in types.ts looks up the key, appends to an existing bucket or creates a new array. No scan through every other endpoint is needed.

**Example.** At 0, 80 and 110 ms, three calls fetch pages 1, 2 and 1. Their sanitized paths are identical. The first and third have the same comparison tag. Only the third is potentially avoidable. If its transfer is 900 bytes and both transfers are known, the estimate is 900 bytes, conditional on the repeat being unnecessary.

**Walkthrough.** main.tsx changes a navigation token on navigation and detaches both listeners on stop. core/normalize.ts keeps decoded size, cache and explicit failure signals. core/types.ts lets old rows omit the new fields. core/capture.ts uses Web Crypto to sign the temporary URL input with a fresh session key. Signatures let us compare without storing query text. A WeakMap associates pending signatures with rows without keeping discarded rows alive. snapshot waits for signatures. In analysis/repetition.ts, groups checks identity and successful status. duplicates advances end until the next start falls outside the window and resumes at end. Disjoint batches avoid counting a repeat twice but can miss a pair straddling the boundary. Regularly spaced groups are suppressed.

**Cost.** Expected O(n) time and O(n) space for chronological input. engine.ts orders a copy once for both time-based detectors, adding O(n log n) time for arbitrary arrival order.

**Interview question.** Why include the method if URLs match? HEAD retrieves metadata while GET may return a body. Treating them as interchangeable can give bad advice.

## 2. Sliding windows for bursts

**Problem and first attempt.** To find five calls in two seconds, count every earlier call for each new start. This repeats work and costs O(n²).

**Improvement and example.** Keep two positions in a sorted endpoint list. For starts at 0, 400, 800, 1200 and 2000 ms, the inclusive window contains five calls. At 2100 ms move the left position past 0. Five calls still fit. The two matching windows share requests, so show one six-request finding.

**Walkthrough.** excessive in repetition.ts stores one left index per threshold. At right position i, advance l until the difference fits. The count is i − l + 1. A stack of ranges combines overlapping intervals, including when a longer threshold bridges earlier groups. Each pushed interval can be popped only once. polling compares each gap with the average gap and softens a regular pattern to informational. Endpoint grouping intentionally combines different query values.

**Cost.** O(nw) expected time for w configured windows and O(n + w) space. With three windows this is linear. Incrementing an index avoids moving the rest of an array when dropping the oldest item.

**Interview question.** Why must starts be sorted? A later completion might have started earlier. A forward-only index could otherwise discard a request that should still count.

## 3. Percentiles and unusual latency

**Problem and first attempt.** A single average can hide a slow tail. Sorting again for each percentile wastes work. A fixed threshold alone can also miss a surprising change on a usually fast endpoint.

**Improvement and example.** Sort known durations once per cohort. percentile in statistics.ts uses linear interpolation at index (n − 1) × p. For 10, 20, 30, 40 ms, P50 is halfway between 20 and 30, or 25. P95 is at index 2.85, giving 38.5 ms. An empty list gives null. A single value is every percentile.

**Walkthrough.** latency.ts groups by method, origin, path and resource type. The middle half of measurements lies between Q1 (P25) and Q3 (P75). Their difference is the interquartile range, IQR. With 12 samples, Q1 of 100 and Q3 of 140, the upper fence is 140 + 1.5 × 40 = 200 ms. A 240 ms request crosses that fence even though it is under 500 ms. Small cohorts and zero IQR use absolute thresholds alone. One request gets at most one latency finding. Waiting includes network travel and possible server work. Timing alone cannot diagnose a database.

**Cost.** O(n log n) worst-case sorting time, O(n) space and O(1) per percentile after sorting.

**Interview question.** Why use quartiles? A single extreme value can pull the mean far upward. The middle half usually changes much less.

## 4. Resource sizes and missing data

**Problem and first attempt.** Checking every row against every rule and reporting every match can duplicate findings. Replacing missing data with zero makes unknown transfers look free.

**Improvement and example.** A JSON response might transfer 80,000 bytes but decode to 600,000 bytes. Only the decoded measurement crosses 500,000. This warrants a look at payload structure without claiming a 600,000-byte network cost.

**Walkthrough.** size.ts uses kind to choose one budget and a recommendation. oversized checks known transfer and decoded bytes and emits a single finding. The decoded field comes from HAR content.size. bodySize has different semantics. Details.tsx displays the distinction. A cached response can still use memory.

**Cost.** O(n) time, constant working space per row and O(n) worst-case output.

**Interview question.** What happens if every size is missing? There is no size finding. The missing count explains why the known-byte total is incomplete.

## 5. HTTP failures and session totals

**Problem and first attempt.** Searching all existing findings for each new error can grow quadratically. Summing bytes from findings also counts a slow, oversized response twice.

**Improvement and example.** Two 503s and a 404 on the same path yield two groups. If each response transfers 100 bytes, session transfer is 300 bytes no matter how many rules fire. Two simultaneous requests lasting 500 ms each can both finish in about 500 ms, so their sum is not page load time.

**Walkthrough.** errors.ts groups by endpoint and status, then selects advice from a lookup table. A missing status alone stays unknown. statistics.ts walks original rows to classify outcomes, groups domain and type counts, and sorts copies for the ten largest and slowest requests. For the mean, it divides known duration sum by known sample count. A missing duration and a 200 ms duration average to 200 ms.

**Cost.** Error grouping takes expected O(n) time and O(n) space. Statistics takes O(n log n) time including sorts and O(n) space.

**Interview question.** Why separate 429 from other client errors? Rate limiting suggests checking call frequency and backoff before changing the request format.

## 6. Prioritizing and presenting a report

**Problem and first attempt.** Finding the next most important result by repeatedly scanning the remaining list takes quadratic time. Running the whole engine on each completion also repeats old work.

**Improvement and example.** Sort once after an explicit click. A Critical finding comes before High. Within High, stronger confidence comes first. With equal confidence, five affected requests outrank two.

**Walkthrough.** engine.ts calls each detector and measures it with a monotonic clock. priority compares severity, confidence, occurrence count, known transfer, maximum latency and finally ID. The first unequal field decides. Finding IDs combine category and first affected request ID. The same input yields the same order. The report groups findings by severity and category. App.tsx saves the snapshot report in React state. Diagnostics.tsx renders the first 100 matches and lets the user reveal more. Native details elements provide keyboard expansion. styles.css uses both text and color for severity. The affected action passes IDs back to App, which creates a Set for quick membership checks. A growing count marks a snapshot outdated. Clearing also clears the report.

**Cost.** For f findings, ranking takes O(f log f) time and grouping takes O(f) expected time. The complete engine uses O(n log n + f log f) time for fixed windows and O(n + f) space, including affected IDs because each detector uses disjoint groups internally.

**Interview question.** Why keep analysis separate from React? It can be run on ordinary arrays in Node or in tests without creating a browser window. Only the panel knows about buttons and rendering.

## Practice

Read tests/scenarios.ts for the seven synthetic website cases. tests/analysis.test.tsx exercises detectors, capture identity and rendered reports. tests/benchmark.ts measures seeded inputs via the separate benchmark command configured in package.json and vite.config.ts. Try changing duplicateMs in a test and predict which request crosses the boundary. Compare the median and P95 in BENCHMARKS.md before interpreting a single fast run.

# Phase 3 · Drawing time without drawing everything

A waterfall shows when each request began and how long it ran. Imagine two downloads. One runs from 0 to 100 ms and the other from 30 to 80 ms. Their bars overlap for 50 ms. The elapsed interval is 100 ms even though the individual durations sum to 150. The overlap alone says nothing about which code initiated either download.

```mermaid
flowchart LR
  A[Completed requests] --> B[Chronological index]
  B --> C[Matching rows]
  D[Report by request ID] --> C
  C --> E[Visible slice]
  E --> F[HTML label buttons]
  E --> G[Canvas bars and ruler]
  H[Zoom and pan] --> G
```

## 1. Ordering and incremental updates

**Problem.** A request that starts first may finish last. Appending in completion order gives a confusing timeline. Sorting the full recording after every event costs O(n log n) per update.

**Implementation.** Timeline.update in src/waterfall/timeline.ts assumes one append-only array per capture. The existing rows length tells it how many inputs it has processed. It sorts the new batch and merges backwards from the end, leaving the earlier prefix untouched. Suppose starts 10, 30 and 50 are indexed and 40 arrives. Move 50 one place right and insert 40. There is no need to touch 10 or 30. Unknown starts sort last. Bounds and filter choices grow with the batch.

**Cost and trap.** For b arrivals and k existing rows crossed, time is O(b log b + k) and the index occupies O(n) space with O(b) temporary batch storage. A very late completion can still cost O(n). Replacing entries in place would invalidate this cache. Clear creates a fresh array and the old chart unmounts.

**Interview question.** Why merge backwards? Moving larger entries first prevents overwriting the smaller values still needed for comparison.

## 2. Converting time into pixels and zooming

**Problem.** Independent scales per request would hide overlap. Using the filtered minimum would shift bars during search.

**Implementation.** geometry subtracts the recording origin, then the viewport start, then multiplies by chart width divided by visible milliseconds. If a request starts at 1,250 ms, the origin is 1,000 and the viewport begins 50 ms after that origin, it appears 200 ms from the left. A 1,000 px chart showing 500 ms uses 2 px/ms. The bar starts at pixel 400 and a 15 ms duration takes 30 px.

The naive way to zoom is to divide the span by two and leave the start alone. This makes the time under the pointer jump. zoom adds (old span − new span) × pointer fraction to the start. At one quarter of a 100 ms window, a zoom to 50 ms advances the start by 12.5 ms. Pixel 25% still refers to time 25 ms. pan clamps the result to the full extent. interval rounds a minimum tick spacing up to a readable multiple. Waterfall.tsx stores a manually positioned start as absolute time so earlier arrivals do not move it.

**Cost and trap.** O(1) time and space per conversion. Rounding the duration before multiplying loses short requests. The minimum visible marker is a rendering convention, never a replacement for the measured duration.

**Interview question.** Why can an anchor move near an edge? Keeping the window inside the recording takes priority when there is no valid way to preserve the anchor.

## 3. Timing phases, painting and hit testing

**Problem.** Seven separate HTML elements for each of 10,000 requests would create tens of thousands of objects for the browser to style, position and paint. A single flat picture would lose keyboard navigation and descriptions.

**Implementation.** Canvas is a bitmap that JavaScript can draw on using commands such as fillRect. It does not automatically create a focusable element per rectangle. src/waterfall/renderer.ts paints the ruler, grid and visible bars. src/panel/Waterfall.tsx keeps corresponding HTML buttons with accessible labels. waterfall.css aligns the metadata and hides secondary fields when space runs out. A device pixel ratio of two uses two backing pixels per CSS pixel along each axis for sharper lines.

segments places contiguous known early phases from the start and receiving and waiting from the end. For a 40 ms connection including 15 ms TLS, draw 25 ms connection and 15 ms TLS. Do not add another 15 ms. Gray areas cover uncertainty. If available phases exceed the total, show the total alone. Numeric evidence is still in Details.tsx. Hit testing asks which rectangle contains the pointer. Instead of scanning every bar, point computes floor((pointer Y + scroll offset) / 28). At Y 20 with 56 px scrolled, the zero-based row is 2. hit checks that row's horizontal extent. place clamps tooltip coordinates.

**Cost and trap.** Constant time and working space per bar or hit test. Drawing costs O(v + t) for v nearby rows and t ticks plus bitmap work. The pixel buffer scales with width × viewport height × pixel ratio squared. Mixing device pixels and CSS coordinates would shift clicks on high-density displays.

**Interview question.** Why are unavailable durations marked with a question mark? Zero is a known measurement and has different meaning from missing data.

## 4. Virtualization and frames

**Problem.** Keeping 10,000 DOM rows in memory costs layout work even though only a few dozen fit. Rebuilding those rows for every pointer movement makes the problem worse.

**Implementation.** virtual returns a range for a fixed 28 px row. With 280 px of height and 560 px scrolled, first is floor(560 / 28) = 20. Exclusive end is ceil(840 / 28) = 30. With five extra rows on each side, render indices 15 through 34. The invisible spacer remains 280,000 px tall for 10,000 rows. This is virtualization. Overscan lets a small scroll reveal existing buttons while React catches up. The Canvas only covers the viewport. Live follow computes the final visible slice before rendering instead of jumping through an intermediate slice.

A browser frame is one opportunity to update the displayed picture. At 60 frames per second the interval is 1,000 / 60 or about 16.67 ms. JavaScript shares this time with style, layout and paint. requestAnimationFrame asks the browser to run code before a forthcoming paint. It is not a guarantee of 60 FPS. The chart schedules initial drawing with this API and cancels obsolete work. During scrolling it paints in the same layout effect as label updates to avoid a trailing frame. ResizeObserver refreshes measured dimensions on resize. Unmount disconnects the observer and removes wheel and resize listeners.

**Cost and trap.** O(1) range calculation and O(v) label work. Clamp offsets when filtering reduces the list. The last visible row may be partial. A giant Canvas would still consume memory even with virtual labels.

**Interview question.** Does virtualization speed up filtering? It reduces rendered elements. A changed filter still scans n rows, which is why the matching list is memoized across unrelated interactions.

## 5. Findings, background work and measurement

**Problem.** Rechecking every finding for each visible request wastes time. Running analysis on the UI thread also prevents input handlers and drawing from running until it returns. This is main-thread blocking.

**Implementation.** lookup builds a Map from request ID to an array of findings. One request can have both a Size and a Latency finding. Building once costs O(a) time and space for a affected-ID references. A lookup costs expected O(1) plus reading the matches. A new report invalidates the Map. App.tsx owns tab navigation and the analysis job. Diagnostics.tsx passes IDs to the waterfall and accepts a focused finding ID for the return journey.

A Web Worker is a separate JavaScript execution environment. It cannot directly update React. src/performance/run.ts posts batches of up to 2,000 normalized rows to src/performance/worker.ts for sessions of 5,000 or more. For example, 5,200 rows travel as 2,000, 2,000 and 1,200. The worker calls the existing analyze once after the final batch. The panel checks the abort signal before accepting results. Each job terminates its worker on completion, failure or cancellation. A small session avoids startup costs.

**Cost and trap.** Message copying adds O(input plus report size) time and space to engine complexity. Sending one huge object can itself stall the UI. Replies still require decoding on the main thread. Worker elapsed time can exceed synchronous elapsed time even when the UI stays more responsive.

**Interview question.** Can clearing the UI alone stop an old report from appearing? No. Cancel the job and check its signal again before committing a result.

**Measuring what a user experiences.** Run npm run benchmark:browser after npm ci with Chrome installed. scripts/browser.mjs supplies the local page in tests/browser.html. tests/browser.tsx creates real React and Canvas views from the seeded fixtures. tests/waterfall.test.ts isolates mathematical and cancellation edge cases. The browser measures a two-frame update proxy described in BENCHMARKS.md. P95 is the value near the slowest five percent after sorting timings. With 61 samples the interpolated rank is 0.95 × 60 = 57, the 58th value. An average can hide these occasional slow frames. Physical display presentation and a real DevTools session still require separate verification.

# Phase 4 · Saving evidence and comparing changes

Think about two experiments. You record a product page, change the image sizes and record the same page again. The first recording is the baseline. The second is the candidate. We want to know which observations changed, whether the change crossed a tolerance and which requests deserve a closer look.

```mermaid
flowchart TD
  Live[Live recording] -->|Save Session| Preview[Sanitized snapshot preview]
  Preview -->|Explicit Save| DB[(Local IndexedDB)]
  DB --> History[Session metadata]
  History -->|Choose A and B| Worker[Comparison worker]
  DB -->|Two request sets| Worker
  Worker --> Groups[Endpoint groups]
  Groups --> Stats[Measurements and changes]
  Stats --> UI[Compare table and budgets]
  UI --> Reports[Local report preview]
  UI --> Inspect[Historical requests and waterfall]
```

## 1. Snapshots and safe serialization

**Problem.** Ordinary JavaScript variables live in memory. Closing the panel loses the live array. Assigning saved = live only creates another name for the same array. A later push could accidentally change what you thought you saved.

**Better approach.** Capture.snapshot takes a slice at the instant the user asks to save. It resolves pending identity comparisons for that slice. The normalized rows are read-only by design. src/storage/serialization.ts then constructs independent row objects from allowed fields, including fresh timing objects. This is serialization in the broader sense of representing application data in a form suitable for storage. IndexedDB copies structured values directly. JSON serialization is only needed for a text report.

**Example and walkthrough.** Suppose the live list has two requests when Save Session opens. A third finishes while you enter your notes. Only the original two reach the preview. If they shared an HMAC tag, ordinal assigns them the same local number. The number means equal within this recording. It carries no key or reusable digest. Different sessions both start numbering at one, so comparing these numbers would be incorrect. The same remapping lets optional diagnostic references point to saved rows without storing their original request IDs.

The serialized URL is rebuilt from origin and masked pathname. An encoded email such as name%40example.test is decoded for inspection, then replaced. The stricter option also hides longer numeric identifiers. Header fields, bodies and the original query are never copied. core/normalize.ts only records whether query information was removed. core/capture.ts tracks the start and stop clock, including across resumed capture. Save.tsx shows the preview. For at least 5,000 rows, storage/prepare.worker.ts accepts batches, constructs the snapshot and returns one preview page at a time. Only the explicit save message writes to IndexedDB.

**Cost and mistake.** Copying n rows takes O(n) space and linear work in the input length. Sorting known durations for the saved median and P95 adds O(n log n) time. Spreading an entire raw request and deleting a few familiar secrets would copy new or unfamiliar sensitive fields.

**Interview question.** Is a shallow copy enough? It protects the list structure. It does not protect mutable nested objects. That is why the serializer constructs a new timing object too.

## 2. IndexedDB, transactions and indexes

**Problem.** Persistent data outlives the current page. A naive implementation might put every recording into one localStorage string. localStorage is synchronous, stores strings and would require parsing and rewriting a large collection to change one name.

**Better approach.** IndexedDB is an asynchronous browser database of key-value collections called object stores. Think of sessions as a catalogue, records as the books and settings as the preferences. Each book and its catalogue entry share a key. An index is an additional ordering of keys that supports lookups by a different field. The created index lets list retrieve metadata in creation order. The panel reverses this order for recent first.

**Example.** With 100 recordings of 10,000 rows each, opening history loads 100 summaries rather than one million requests. Opening one recording fetches one summary and one array of 10,000 rows. The repository uses a whole session as the request batch. It does not start 10,000 separate transactions.

**Walkthrough.** In storage/database.ts, openDatabase supplies a database version. A migration is code that changes the structure while preserving earlier values. The oldVersion checks create the original two stores for version 1 and add settings for version 2. A fresh installation runs both steps. The database version is separate from the saved data schema and analysis engine version.

A transaction is a unit of work that either commits or rolls back. Repository.save adds the metadata and rows inside the same read-write transaction. If adding the second half fails, the first half is rolled back. The write helper waits for transaction completion. A successful first request alone would be too early to report success. edit reads and updates metadata inside one transaction. erase removes both keys. retain walks the date index and checks age, pinned status and baseline status. The default policy is manual.

**Cost and mistake.** For h sessions, listing, scanning and materializing metadata costs O(h) work and space, plus up to O(h log h) for UI sorting. Index access avoids loading request bodies of other recordings. There is no guarantee about exact IndexedDB implementation costs. Saving or loading an n-row bundle still copies O(n) data. Never await unrelated network or timer work in the middle of a transaction, since it can become inactive.

**Interview question.** Does a successful save make a permanent backup? No. A browser can clear local data. An extension uninstall or profile change can also make it unavailable.

## 3. Matching requests across recordings

**Problem.** Request 17 in one recording could be a script and request 17 in another could be an image. A random capture ID and an HMAC scoped to one session do not identify a resource across builds. A nested loop checking every pair would perform 100 million comparisons on two 10,000-row lists.

**Improvement.** A composite key combines multiple observations. comparison/matching.ts uses a Map keyed by an encoded tuple containing method, origin plus path, and resource type. The runtime uses hashing to locate a likely bucket quickly and checks key equality. A JSON tuple avoids accidental collisions from inserting a separator into a string.

**Worked example.** The baseline calls GET /items three times. The candidate calls it twice and POST /items once. The GET bucket has counts 3 and 2. The POST bucket has counts 0 and 1. No GET is arbitrarily paired with a particular candidate call. A query-presence flag downgrades matching to endpoint aggregation. Different pages can share one visible path. Masked identifiers or missing structural fields produce ambiguity.

A configured GET /users/:id pattern matches one nonempty segment at that location. Without the pattern, 123 and 456 stay separate. Fingerprint grouping is opt-in for script and stylesheet filenames. Removing every number would incorrectly merge /v1 and /v2. Even equal visible fields cannot establish identical response contents.

**Cost and trap.** Expected O(n + m) time and space before sorting with bounded URL lengths and a fixed pattern list. With p patterns and path length L, matching can take O((n + m) × (p + 1) × L). A pattern that is too broad can hide regressions by pooling unrelated calls.

**Interview question.** Why do repeated endpoints need distributions? Arrival order changes with concurrency. Comparing medians of groups avoids inventing one-to-one relationships.

## 4. Diffs, quality and regression rules

**Problem.** A diff describes what changed between two inputs. Reporting every numerical difference as a regression would produce many false alarms.

**Implementation.** comparison/types.ts describes saved metadata, signals, rules and profiles. aggregation.ts builds per-row diagnostic associations and summarize sorts the known durations, counts outcomes and tracks coverage. engine.ts runs matching, summarizes each side per group, then computes session and resource-level changes. It records quality warnings for different conditions, small samples and missing observations.

**Example.** Going from 80 to 100 requests gives 100 − 80 = +20 and 20 / 80 × 100 = +25%. Going the other way gives −20%, because the denominator changed. Going from zero to three failures is three new failures. A percentage would require division by zero and is unavailable. Zero to zero is unchanged. Missing data is different again. A partially reported 20 KB could hide another megabyte. The engine keeps the known number and suppresses a misleading difference.

In regression.ts, change checks both the absolute and relative thresholds. Going from 10 requests to 12 is +20% but only two extra requests. Going from 100 to 114 adds 14 but only 14%. Neither crosses both default gates. Going from 100 to 115 reaches both. Ranking uses severity, multiples of the absolute gate and the metric name. Endpoint changes explain what to inspect. A change in P95 is not the sum of changes in endpoint P95s.

**Noise and causality.** Background requests, cache hits, device load and different actions can change the numbers. Seeing slower requests alongside a deployment is a correlation. It cannot distinguish the deployment from a slower network or an overloaded upstream service. Repeat a controlled scenario, compare several runs and investigate the timing breakdown. More requests may deliver a valuable feature. The recorded activity interval does not measure when the page became usable.

**Cost and trap.** Let N be total requests, G the number of groups and A the number of request-to-finding links. Aggregation sorts duration arrays for several fixed partitions. Summed across the groups this is at most O(N log N). Ranking a fixed number of metrics with sorted contributor lists adds O(G log G). Expected working space is O(N + A + G). Large numbers of distinct paths increase output size even with the same request count.

**Interview question.** If the median improves but P95 gets worse, is the result contradictory? No. Typical requests can improve while the slowest group deteriorates.

## 5. Budgets and the interface

**Problem.** A candidate can be better than the baseline yet still exceed the product's target. A regression is a change. A budget is an independent maximum.

**Example.** A 700,000-byte transfer against a 500,000-byte limit is 200,000 over and uses 140% of the budget. Exactly 500,000 passes. At a zero error limit, one error fails but percent used is undefined. An unavailable measurement is insufficient data.

**Implementation.** evaluate in aggregation.ts checks an enabled profile. Budgets.tsx manages named limits, including the optional mobile example. It leaves blank limits unset. A straightforward version would perform a new database read for every limit. This version passes one in-memory session and uses a fixed set of scans plus sorting for API latency. Worst-case work with the current fixed budgets is O(N log N), space O(N). Never use a fallback of zero for missing transfer size or a missing diagnostic report.

**Interview question.** Can a 20% improvement still fail? Yes. Reducing a 1 MB payload to 800 KB still exceeds a 500 KB budget.

App.tsx holds live and historical state separately. Sessions.tsx manages metadata pages, retention and pair selection. performance/compare.ts starts and cancels jobs. performance/comparison.worker.ts opens the local database, reads two IDs and optionally recomputes diagnostic signals in memory. Sending IDs avoids cloning two full request lists from React. ComparisonTable.tsx shows zero-based paired bars, warnings, rankings and paginated results. Selecting a group returns the matching side's IDs to the existing request filter. Waterfall.tsx can reuse a relative zoom window between saved recordings. sessions.css handles narrow controls and scrollable data tables.

## 6. Exports, measurements and tests

**Problem.** Dumping every internal object could leak identity fields and generate unsafe spreadsheet cells. reports/export.ts selects measurements, masks paths again, avoids request IDs and emits a versioned JSON object, CSV rows or Markdown. Report.tsx previews reports and handles local downloads. For CSV a comma stays inside quotes and an embedded quote is doubled. Formula-like strings get a leading apostrophe. Markdown output escapes markup. Numeric negative differences remain numeric. Serialization takes O(output length) time and memory. Large exports may temporarily block rendering.

**Interview question.** Does quoting CSV prevent spreadsheet formulas? No. A spreadsheet can still interpret a quoted cell beginning with an equals sign as a formula.

tests/pairs.ts generates reproducible changes from seed 73. tests/comparison.bench.ts measures matching, aggregation and regression separately. tests/comparison.test.ts checks arithmetic, missing data, grouping, budgets and exports. tests/persistence.test.ts uses fake-indexeddb to reproduce migration and rollback cases cheaply. scripts/sessions.mjs drives Chrome through the complete UI and reloads the test page. tests/storageBench.tsx measures the real database and rendering via scripts/browser.mjs. The stopwatch runs through the database completion callback, not just the call that queued the write. Preparing synthetic input is timed separately. Two frame callbacks give a visual scheduling estimate. Generalizing from one machine, a small catalogue or a handful of repeated paths would be a mistake.
