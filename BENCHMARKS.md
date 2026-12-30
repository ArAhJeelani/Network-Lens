# Diagnostics benchmarks

Run `npm ci` and then `npm run benchmark` in the repository root. The benchmark runs separately from the normal unit suite. tests/benchmark.ts prints the machine details and one JSON record per size.

## Measured on December 30, 2026

Node v26.13.1, Vitest 5.1.2, Windows 10.0.26300, Snapdragon X X126100 Qualcomm Oryon CPU, 8 logical processors and approximately 16 GiB RAM. The following values are from the final measured run, rounded to three decimals.

| Requests | Generation ms | Median ms |  P95 ms | Requests/s |
| -------: | ------------: | --------: | ------: | ---------: |
|      100 |         0.434 |     1.096 |   2.031 |     91,233 |
|    1,000 |         0.712 |     9.618 |  11.656 |    103,968 |
|   10,000 |         8.910 |    70.632 |  87.685 |    141,580 |
|   50,000 |        43.449 |   412.856 | 467.795 |    121,108 |

Both median and P95 were below the 100 ms target at 1,000 and 500 ms at 10,000 on this run.

### Median detector times in milliseconds

| Requests | Duplicates | Frequency | Latency |   Size | Errors |
| -------: | ---------: | --------: | ------: | -----: | -----: |
|      100 |      0.183 |     0.208 |   0.188 |  0.103 |  0.012 |
|    1,000 |      1.142 |     1.628 |   1.143 |  0.438 |  0.105 |
|   10,000 |     10.270 |     9.702 |  12.442 |  4.014 |  0.569 |
|   50,000 |     58.000 |    47.302 |  60.543 | 26.349 |  3.806 |

## Method and limits

tests/scenarios.ts generates normalized rows once per size, using a linear congruential generator reset to seed 73. The workload uses 80 possible endpoints, roughly one quarter images and the rest JSON, 5% expected 503s, variable delays and clustered starts, with a new navigation every 500 rows. It deliberately includes unordered timestamps. Generation is timed separately. Each size gets three warm-ups followed by eleven timed executions on the same rows. Each sample measures analyze with performance.now, including sorting, statistics, grouping and ranking. Median and P95 interpolate at ranks 5 and 9.5 (zero-based). Throughput divides row count by median seconds using the four-decimal millisecond output.

Detector medians exclude shared work and cannot be added to recover the overall median. No forced garbage collection or CPU isolation. Eleven samples provide a rough tail estimate. Power settings, runtime compilation, garbage collection, endpoint diversity and machine load can all change results.

The benchmark excludes Chrome event delivery, identity signing, snapshot preparation, React rendering and user interaction. At 50,000 requests the synchronous computation alone could pause the panel for several hundred milliseconds. Latency grouping and duplicate grouping were the most expensive individual detectors. Profile shared sorting, report allocation and interaction latency in Chrome before deciding on background execution or reducing full sorts for top-ten lists.

## Phase 3 · Browser performance

Reproduce with npm ci and npm run benchmark:browser. The --check option runs only the interaction checks and screenshots. Use npm run benchmark:browser -- --visual to skip repeated analysis measurements and isolate rendering. The machine was the same Snapdragon X system as above, with Chrome 159.0.8154.113 headless, 1280 × 800 CSS pixels at device pixel ratio 1. Scripts use Playwright Core with a production Vite test entry. All browser requests are intercepted locally. The extension's capture API is replaced by synthetic input. Canvas, React, workers and event handling run in Chrome.

### Method

- Seed 73, same scenario generator as the Node benchmark. The dedicated visualization mount fills a main element. The separate integration pass uses the entire App. Screenshots are synthetic and were inspected at 1280 × 800, 1160 × 460 and 420 × 800.
- For each size the full command warms up both analysis paths once, then measures 21 synchronous and 21 application-path analyses on identical rows. Sync measures engine elapsed time. Dispatch measures the entire application job including messaging. Overhead is dispatch minus engine time per sample. It includes worker creation, scheduled yields, cloning in both directions and scheduling, not just serialization.
- Each visual operation has three warm-ups then 21 measurements, except incremental updates with 61 measurements. The update clock begins immediately before the action or normalized row append and ends at the second subsequent animation-frame callback. This includes the synchronous React commit and a rendering opportunity between callbacks. It is a scheduling proxy, not a physical presentation timestamp. At 60 Hz two callbacks commonly produce about 33 ms. It excludes capture batching, hardware input delay and DevTools overhead. Initial rendering measures a fresh component mount on prepared rows. Incremental updates append one row per sample with live follow and the previous report enabled. Dataset size is the starting count.
- Scroll cadence uses 90 consecutive animation-frame gaps while scrolling 12 CSS px per callback. A delayed frame is a gap above 25 ms. This cannot directly measure compositor drops. Long tasks are observed via PerformanceObserver during visualization including warm-ups. Heap samples use Chrome performance.memory after updates, exclude worker and GPU memory and are neither peaks nor retained-size estimates. No forced garbage collection.
- Browser interaction assertions cover synthetic capture, report creation, scoped navigation, colored Canvas pixels, hover, click, keyboard and pointer controls, filtering, details, linked findings and clear. Page errors fail the run.

### Analysis in Chrome

Preliminary synchronous profiling after warm-up measured 5–10 ms at 1,000, 30–44 ms at 5,000, 56–73 ms at 10,000 and 300–368 ms at 50,000. The 5,000-row case already consumed more than one 60 Hz frame. That observation motivated a worker threshold of 5,000. Smaller sessions retain the direct path.

Measured milliseconds, median / P95. Initial call measures time until the application function returns its Promise, including worker creation and the first chunk for large inputs. The complete analysis run preceded the final label memoization change, which does not touch analysis.

|   Rows |          Sync | Initial call |      Dispatch |  Engine in job |      Overhead |
| -----: | ------------: | -----------: | ------------: | -------------: | ------------: |
|    100 |     0.5 / 0.9 |    0.5 / 1.1 |     0.5 / 1.1 |      0.5 / 1.1 |         0 / 0 |
|  1,000 |     6.7 / 9.3 |    6.6 / 7.5 |     6.6 / 7.5 |      6.6 / 7.5 |       0 / 0.1 |
| 10,000 |   71.9 / 82.1 |    3.7 / 4.4 | 386.2 / 465.7 |  251.1 / 302.1 | 134.2 / 168.1 |
| 50,000 | 351.3 / 432.7 |    3.3 / 4.7 |    804 / 1553 | 455.5 / 1082.3 | 353.3 / 498.4 |

Posting one large message previously occupied the calling thread for medians of 16.5 and 114.3 ms at 10,000 and 50,000. Batches of 2,000 now yield between chunks. The shorter initial call excludes subsequent chunks and result decoding. Worker turnaround is considerably slower than direct analysis. Measure main-thread result decoding and consider compact report transport before extending the engine. The benchmark includes no user navigation or capture during the job.

### Rendering

The first full-height run at 10,000 had 57.7 ms P95 incremental latency, missing the 50 ms goal. Computing the live-follow slice before commit avoided a second render. With 61 measured updates the next full run reached 33.5 ms at 10,000 and 33.7 ms at 50,000. Its 50,000-row continuous scroll fell to 36 FPS with eight delayed gaps and one 122 ms long task during the visualization pass. Other system activity overlapped part of this run. The exact cause cannot be established from these counters. Memoizing label buttons avoids repeating unchanged timing descriptions during scrolling. The isolated visual rerun below includes that change. Different machine load and test isolation also affect comparisons.

| Operation in ms, median / P95 |         100 |       1,000 |      10,000 |      50,000 |
| ----------------------------- | ----------: | ----------: | ----------: | ----------: |
| Initial                       | 33.4 / 34.3 | 33.3 / 33.6 | 33.3 / 34.1 | 33.4 / 33.8 |
| Incremental                   | 33.3 / 33.5 | 33.3 / 33.5 | 33.3 / 33.5 | 33.3 / 33.5 |
| Scroll                        | 33.3 / 34.5 | 33.3 / 34.6 | 33.4 / 33.9 | 33.4 / 33.7 |
| Zoom                          | 33.3 / 33.4 | 33.3 / 33.6 | 33.3 / 33.6 | 33.3 / 33.5 |
| Pan                           | 33.3 / 33.4 | 33.3 / 33.5 | 33.3 / 33.5 | 33.3 / 33.4 |
| Apply filter                  | 33.3 / 33.5 | 33.3 / 33.4 | 33.3 / 33.5 | 33.3 / 33.8 |
| Clear filter                  | 33.3 / 33.4 | 33.3 / 33.4 | 33.4 / 33.7 | 33.3 / 33.6 |
| Selection                     | 33.3 / 33.5 | 33.4 / 33.4 | 33.3 / 33.5 | 33.3 / 33.5 |
| Enable indexed overlay        | 33.3 / 33.5 | 33.4 / 33.5 | 33.3 / 33.5 | 33.3 / 33.4 |
| Frame interval                | 16.7 / 16.8 | 16.7 / 16.8 | 16.7 / 16.8 | 16.7 / 16.8 |
| Heap MiB                      |           7 |           7 |          19 |          56 |

All four isolated passes had 31 label buttons at the final scroll position, 60 scheduled FPS, zero gaps over 25 ms and zero observed long tasks during visualization. The incremental goal was met in this test environment. These figures cannot guarantee comparable performance for live capture on other hardware.

### Final Phase 3 Node check

Same Node methodology as Phase 2. A preliminary run before editing measured 74.34 ms median at 10,000 and 427.96 ms at 50,000. During a separate run under load these reached 235.63 and 1,281.40 ms respectively. The final run after the browser suite exited is below. There were no changes to the five detectors.

| Requests | Median ms | P95 ms | Requests/s |
| -------: | --------: | -----: | ---------: |
|      100 |      0.89 |   1.22 |    112,070 |
|    1,000 |      9.61 |  20.68 |    104,105 |
|   10,000 |     72.31 |  88.57 |    138,293 |
|   50,000 |    423.55 | 512.62 |    118,049 |

## Phase 4 · Saved sessions and comparisons

Measured December 30, 2026 on the same Windows 10.0.26300 Snapdragon X X126100 system with 8 logical processors, 16 GiB RAM, Node 26.13.1 and Chrome 159.0.8154.113. Commands run from the repository root after npm ci. All inputs are synthetic. Times are milliseconds unless specified. Percentiles use the existing interpolated estimator.

### Comparison engine

Run npm run benchmark:comparison. tests/pairs.ts uses seed 73 and deterministic index-based changes. Each pair contains untouched observations, 5% and 70% duration reductions, fourfold delays, fivefold transfer increases, missing sizes, a removed route, new routes, a frequent route and ambiguous masked paths. Session preparation and generation are excluded. The engine runs three warm-ups and 15 measured comparisons per size. A separate identical-session check runs once per size. These pairs have no diagnostic snapshots or enabled budgets. Timings exclude worker startup, database reads, UI and optional reanalysis.

| Rows per side | Generation | Match median / P95 | Aggregate median / P95 | Rules median / P95 | Total median / P95 | Combined rows/s |
| ------------: | ---------: | -----------------: | ---------------------: | -----------------: | -----------------: | --------------: |
|           100 |       3.87 |        0.23 / 0.32 |            0.59 / 0.98 |        0.07 / 0.12 |        0.91 / 1.33 |         219,780 |
|         1,000 |      14.53 |        1.54 / 2.38 |            3.06 / 4.91 |        0.05 / 0.10 |        4.59 / 6.63 |         435,730 |
|        10,000 |     132.44 |      13.83 / 15.96 |          28.79 / 34.20 |        0.09 / 0.17 |      42.57 / 49.45 |         469,814 |
|        50,000 |     564.80 |     83.03 / 129.14 |        198.67 / 246.86 |        0.15 / 0.28 |    281.33 / 376.22 |         355,454 |

The 150 ms and 750 ms median targets were met at 10,000 and 50,000 per side. Identical checks took 1.54, 4.53, 41.90 and 334.80 ms. Node heap changes across the 15 runs in ascending size order were approximately +1.51, −4.96, +0.03 and +17.46 MiB. These values include normal garbage collection and are neither peaks nor leak estimates. Median stage times need not sum to the median total. Aggregation and percentile sorts dominate the larger runs. A workload containing tens of thousands of unique endpoints would produce a much larger result.

### Real Chrome IndexedDB

Run npm run benchmark:storage. Playwright supplies the local production-mode test bundle at an isolated localhost origin. The storage test first performs a real page reload and exercises saving, restoring the unsaved live view, swapping, reanalysis, filtering, navigation, three downloads, deletion, the 10,000-row save worker and a named budget. It does not install the extension. Storage tests below use a prebuilt snapshot and the repository directly, two warm-ups and eleven retained iterations. Measurements include the atomic write through completion and reading the full row batch on load. They exclude signing, snapshot creation, preview, user input and time spent in the save dialog. Listing reads a small catalogue containing the synthetic saved recordings and a single benchmark entry. Test collections with thousands of sessions separately.

|   Rows | Save median / P95 | Load median / P95 | List median / P95 | Delete median / P95 |
| -----: | ----------------: | ----------------: | ----------------: | ------------------: |
|    100 |       0.90 / 1.30 |       0.70 / 1.00 |       0.60 / 0.85 |         0.60 / 0.75 |
|  1,000 |       3.50 / 3.85 |       3.00 / 3.45 |       0.60 / 0.75 |         0.50 / 0.70 |
| 10,000 |     30.10 / 32.40 |     25.40 / 27.40 |       0.70 / 0.85 |         1.00 / 7.65 |
| 50,000 |   157.90 / 163.00 |   126.90 / 145.75 |       0.70 / 0.80 |         3.60 / 8.50 |

Both 10,000-row repository targets were met, under 1,000 ms for save and 500 ms for load. Generating both sessions took 2.6, 16.2, 129.3 and 681.9 ms respectively. Snapshot preparation and writing run in a separate worker in the panel from 5,000 rows onwards. Large loads and exports can still occupy the main thread.

| Rows per side | Endpoint groups | Mount median / P95 | Scroll median / P95 | Long tasks | Longest ms |
| ------------: | --------------: | -----------------: | ------------------: | ---------: | ---------: |
|           100 |              73 |        30.6 / 30.8 |        33.4 / 33.45 |          0 |          0 |
|         1,000 |             132 |       25.6 / 26.15 |         33.4 / 33.5 |          0 |          0 |
|        10,000 |             146 |        24.9 / 28.3 |        33.4 / 33.45 |          0 |          0 |
|        50,000 |             146 |       17.8 / 23.25 |         27.1 / 32.5 |         26 |        130 |

Mount uses an already compared result, React commit and two subsequent animation-frame callbacks. Scroll moves the 50-row page by 300 px with the same two-frame proxy. The varying position within a frame affects results. Smaller timings at higher counts are not evidence that more data is faster. The long-task observer covers the entire storage and table loop, including warm-ups. It cannot attribute all 26 stalls to a specific operation.

### Worker reuse experiment

At 10,000 records, one warm-up and seven measured fresh/reused pairs with the same 2,000-row chunks gave fresh worker median / P95 of 134.2 / 137.24 and reused worker 108.7 / 112.57. Reuse lowered median turnaround by about 19% here. This fixed-order experiment includes runtime warm-up and copying. It does not isolate serialization cost or measure idle memory. The production diagnostic client still terminates workers after jobs for cancellation and data lifetime control. The comparison worker instead loads recordings by ID directly. Further testing should isolate result decoding and long-lived worker memory.

### Earlier phase checks

The pre-edit run of npm run benchmark had medians of 1.74, 25.13, 239.47 and 1,346.69 ms. The final rerun and npm run benchmark:browser are below. Machine load varied substantially. No causal speedup can be inferred.

|   Rows | Node analysis median / P95 | Chrome sync median / P95 | Chrome job median / P95 | Waterfall incremental median / P95 | Scroll FPS | Labels |
| -----: | -------------------------: | -----------------------: | ----------------------: | ---------------------------------: | ---------: | -----: |
|    100 |                1.07 / 2.33 |                0.4 / 1.0 |               0.5 / 0.8 |                        33.4 / 33.5 |         60 |     31 |
|  1,000 |              28.95 / 51.46 |                4.4 / 5.3 |               4.3 / 5.1 |                        33.3 / 33.5 |         60 |     31 |
| 10,000 |              70.42 / 96.80 |              54.1 / 63.8 |           152.4 / 274.9 |                        33.3 / 33.5 |         60 |     31 |
| 50,000 |            390.29 / 442.72 |            331.8 / 363.2 |         853.5 / 1,014.8 |                        33.3 / 33.6 |         60 |     31 |

The Phase 3 full browser methodology applies. No continuous scroll gap exceeded 25 ms. One 50 ms visualization long task appeared at 50,000. The prior 50 ms P95 incremental target at 10,000 was met. All Chrome checks used real browser APIs with synthetic traffic. No live website, Ijabah or actual DevTools reopening was measured.
