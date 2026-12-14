# Local HTML load smoke test

On 14 December 2026 at 15:29:05 WAT (14:29:05 UTC), all **16 of 16** requests returned HTTP 200 and passed the HTML checks. The median request took **26.82 ms**. Observed times ranged from 13.91 to 275.68 ms. No request timed out or required a retry.

The Windows development machine ran both the local web preview and Python 3.11.9. The local Next.js build manifest marked all four routes as static. Times below are in milliseconds.

| Public path | Round 1 | Round 2 | Round 3 | Round 4 | HTTP 200 |
| --- | ---: | ---: | ---: | ---: | ---: |
| `/` | 138.59 | 15.61 | 26.27 | 26.36 | 4/4 |
| `/about` | 275.68 | 30.41 | 13.91 | 14.65 | 4/4 |
| `/learn` | 216.67 | 37.95 | 14.73 | 14.38 | 4/4 |
| `/heritage` | 193.17 | 18.55 | 28.53 | 27.29 | 4/4 |

The first round was slower across all four paths. The result includes every request, with no warm-up discarded. Cache state and other machine activity were uncontrolled, so this run cannot establish the cause.

## Repeat the check

With the EDEN NEXUS web preview already serving HTTP on `127.0.0.1:3000`, run the [standard-library script](../../tests/performance/local_smoke.py) from the repository root.

```sh
python tests/performance/local_smoke.py
```

The script accepts no arguments. It opens a fresh connection for each GET and allows only the four paths above on the fixed IPv4 loopback address. It sends eight pairs of requests using two workers and waits 250 ms after each completed pair before starting the next. Each socket operation has a five-second timeout. There are no retries, redirects or proxy lookups.

A request passes if the server returns HTTP 200, the content type is HTML, the body fits within 512 KiB, and it contains the EDEN NEXUS name and a closing HTML tag. The script exits with code 1 if any check fails. Its JSON output reports the start time, counts, median of successful requests, and each path, HTTP status, outcome and latency. It records no headers, response bodies, credential values or raw error messages.

Elapsed time uses a monotonic clock from just before the request through connection setup, response transfer, document checks and close. Scheduling waits and the deliberate pauses are excluded.

## Scope

This is a smoke test, not a capacity test. It checks public HTML delivery on one machine. It sends no cookies, runs no client scripts, loads no dependent assets and calls no API endpoints. It cannot establish browser rendering speed, Core Web Vitals, API or database performance, sustainable throughput, production network latency or resilience under peak demand.
