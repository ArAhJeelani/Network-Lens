# Network Lens validation

## Completed engineering checks

- [x] Reproduced Phase 2 unit and analysis benchmark baseline.

## Outstanding manual validation

- [ ] Verify live Phase 2 diagnostics in Chrome DevTools.
- [ ] Verify real website capture after Phase 2.
- [ ] Test Network Lens against Ijabah.
- [ ] Record Ijabah's baseline network performance.
- [ ] Validate findings before modifying Ijabah.
- [ ] Measure improvements after legitimate optimizations.
- [ ] Evaluate diagnostic precision across at least 20 websites using a manually labelled dataset.
- [ ] Verify performance on large real-world recordings.
- [ ] Manually verify Phase 3 waterfall interactions.

## Phase 3 engineering verification

- [x] Implemented the local waterfall, worker, navigation and filtering.
- [x] Exercised Chrome Canvas with synthetic rows, including the 50,000-row stress run.
- [x] Inspected narrow, wide and short synthetic screenshots.
- [x] Documented benchmark results and limitations separately from manual work.

## Phase 4 engineering verification

- [x] Implemented local opt-in snapshots, history, retention, comparison, budgets and report previews.
- [x] Exercised persistence across an isolated Chromium page reload using real IndexedDB and synthetic requests.
- [x] Measured seeded pair comparison, IndexedDB operations, rendering and diagnostic-worker reuse.
- [x] Inspected wide, short and narrow comparison screenshots.

## Phase 4 outstanding manual validation and follow-up

- [ ] Verify persistent storage after closing and reopening Chrome DevTools.
- [ ] Test a real Ijabah before-and-after comparison.
- [ ] Validate endpoint matching manually, including parameterized routes and build assets.
- [ ] Review stored data for privacy with representative, non-secret examples.
- [ ] Verify exported reports contain no sensitive information before sharing.
- [ ] Validate performance budgets against real recordings.
- [ ] Test large saved session collections and quota pressure.
- [ ] Investigate Web Worker serialization overhead in live DevTools, building on the synthetic reuse trial.
- [ ] Verify comparison accuracy against known controlled changes in a real application.
