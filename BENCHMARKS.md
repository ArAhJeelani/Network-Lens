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
