# Browser acceptance

Use a development instance with a disposable test database. The suite creates fictional accounts, writes journal entries and ratings, saves progress and exercises the local payment simulator. Browser traces from failures can contain test session details. Keep them local.

1. Follow the root setup guide, including migrations and the development seed. Start the API on port 8000 and the Next.js app on port 3000.
2. Install root dependencies with `npm ci`. On Windows, the configuration can use installed Chrome or Edge. On other systems use `npx playwright install chromium`. An explicit EDEN_CHROMIUM_PATH selects another compatible executable.
3. Type-check the Playwright configuration and browser tests with `npx tsc -p tests/e2e/tsconfig.json`.
4. Run `npm run test:e2e` from the repository root. The default E2E_BASE_URL is http://127.0.0.1:3000. Use only a local or explicitly approved development instance. The configuration uses one worker to avoid competing writes to screenshot evidence.

The suite checks these behaviors.

- Register, enroll, complete each lesson and verify a certificate. Save a private reflection, cancel deletion, log out, log in again and check saved progress.
- Sign in to the same account in two separate contexts. Revoke one session, confirm a 403 response there, then check the original session still works.
- Read both editions of a teaching resource, save a rating and verify it after a reload.
- Inspect a library item, filter historical material by year and compare an uncited research prompt with a cited reading. The test checks the destination URL without visiting an external website.
- Look up an approved course passage and check the insufficient-evidence message for an unmatched search.
- Reject an invalid institution invitation and withhold the discussion board.
- Simulate a Mobile Money payment, check the test coupon and inspect account history. No funds move.
- Select French, check translated course data and retain the language, dark theme and low-data audio preference after navigation.
- Open the mobile menu, navigate and check layout overflow. Test keyboard access, form feedback and recovery after a simulated 503 catalog response.
- Check the manifest, icons, worker activation, sensitive response headers, CacheStorage boundaries and offline navigation.
- Play public narration, switch playback rate, save a recording in IndexedDB and play and delete it offline. The browser mutes the audio element and checks that the media clock advances. This check does not establish output quality on physical speakers.

Browser captures use fictional accounts and demonstration material. The screenshot index records the latest capture for each filename, including the viewport, timestamp, address and SHA-256 digest. The generator verifies those digests before placing captures into either document.

The workflow at `.github/workflows/browser.yml` provisions a disposable SQLite database, builds the standalone frontend and runs the browser suite against both local processes. A workflow definition does not establish a successful remote run. The acceptance matrix and test report record the actual scope of the validation.

## Local performance sample

Run `node tests/e2e/measure.mjs` after starting the app and API. The runner requires a loopback target. Set `EDEN_MEASURE_BUILD` to the tested build type for attribution. It records six fresh browser contexts, three at each viewport, and writes raw samples and medians to `docs/testing/local-performance.json`. The narrow viewport still uses a desktop browser. No network or CPU throttling is applied. The measurement window ends one second after the course link, fonts and eager images are ready. These local observations cannot predict field Core Web Vitals.
