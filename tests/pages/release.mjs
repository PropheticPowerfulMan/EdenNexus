// Confirm the actual Pages release, independently of the workflow's deployment status.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";

const commit = process.argv[2] || process.env.GITHUB_SHA;
assert.match(commit, /^[a-f0-9]{40}$/, "Pass the full deployment commit");
const scope = "/EdenNexus/";
const expected = createHash("sha256")
  .update("eden-nexus:" + scope + "\n" + commit)
  .digest("hex");
const endpoint = new URL("https://propheticpowerfulman.github.io/EdenNexus/app-version.json");

for (let attempt = 1; attempt <= 15; attempt++) {
  endpoint.searchParams.set("check", commit + "-" + attempt);
  try {
    const response = await fetch(endpoint, {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    assert.equal(response.status, 200);
    const release = await response.json();
    assert.deepEqual(release, { app: "eden-nexus", scope, version: expected });
    console.log("Published PWA version matches", commit);
    break;
  } catch (error) {
    if (attempt === 15) throw error;
    await wait(6000);
  }
}
