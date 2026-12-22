"""Check four public HTML documents on the local preview. No configurable targets."""

import json
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from http.client import HTTPConnection, HTTPException
from statistics import median
from time import perf_counter, sleep
from typing import NamedTuple

ROUTES = ("/", "/about", "/learn", "/heritage")
BODY_LIMIT = 512 * 1024


class Result(NamedTuple):
    route: str
    status: int | None
    outcome: str
    elapsed_ms: float


def read_page(route: str) -> Result:
    if route not in ROUTES:
        raise ValueError("Only the fixed public pages are allowed")

    # Direct numeric loopback only. No proxy resolution, cookies or redirect handling.
    client = HTTPConnection("127.0.0.1", 3000, timeout=5)
    status = None
    started = perf_counter()
    try:
        client.request("GET", route, headers={"Accept": "text/html", "Connection": "close"})
        with client.getresponse() as response:
            status = response.status
            body = response.read(BODY_LIMIT + 1)
            if status != 200:
                outcome = "unexpected_status"
            elif len(body) > BODY_LIMIT:
                outcome = "body_limit"
            elif (response.headers.get_content_type() != "text/html"
                  or b"UFALME Group" not in body or b"</html>" not in body):
                outcome = "invalid_document"
            else:
                outcome = "ok"
    except TimeoutError:
        outcome = "timeout"
    except (OSError, HTTPException):
        outcome = "connection_or_protocol_error"
    finally:
        client.close()

    return Result(route, status, outcome, (perf_counter() - started) * 1000)


def main() -> int:
    if len(sys.argv) != 1:
        raise SystemExit("No arguments accepted. The destination and request budget are fixed.")

    started = datetime.now(timezone.utc)
    results = []
    with ThreadPoolExecutor(max_workers=2) as pool:
        for index in range(0, 16, 2):
            if index:
                sleep(0.25)
            batch = (ROUTES[index % 4], ROUTES[(index + 1) % 4])
            results.extend(pool.map(read_page, batch))

    successful = [row.elapsed_ms for row in results if row.outcome == "ok"]
    report = {
        "started_utc": started.isoformat(timespec="seconds"),
        "requests": len(results),
        "successful": len(successful),
        "median_success_ms": round(median(successful), 2) if successful else None,
        "samples": [row._asdict() | {"elapsed_ms": round(row.elapsed_ms, 2)} for row in results],
    }
    print(json.dumps(report, indent=2))
    return int(len(successful) != len(results))


if __name__ == "__main__":
    sys.exit(main())
