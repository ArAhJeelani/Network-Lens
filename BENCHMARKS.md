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
