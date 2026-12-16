// Confirm the actual Pages release, independently of the workflow's deployment status.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";

const commit = process.argv[2] || process.env.GITHUB_SHA;
assert.match(commit, /^[a-f0-9]{40}$/, "Pass the full deployment commit");
const scope = "/EdenNexus/";
const expected = createHash("sha256")
  .update("eden-nexus:" + scope + "\n" + commit)
  .digest("hex");
const endpoint = new URL(
  "https://propheticpowerfulman.github.io/EdenNexus/app-version.json",
);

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

// Verify the files delivered by Pages, independently of the build workspace.
// A successful release marker alone does not guarantee that both guides and
// all of their page images have propagated through the CDN.
const guideRoot = new URL("../../docs/user-guides/public/", import.meta.url);
const index = JSON.parse(
  await readFile(new URL("index.json", guideRoot), "utf8"),
);
const files = ["index.json"];
for (const lang of ["en", "fr"]) {
  const edition = index[lang];
  assert.equal(edition.edition, "public");
  assert.equal(edition.navigation.length, 7);
  assert.equal(edition.pages.length, 12);
  files.push("eden-nexus-" + lang + ".pdf");
  for (const n of edition.pages.keys())
    files.push(lang + "/" + (n + 1) + ".webp");
}
const digest = (data) => createHash("sha256").update(data).digest("hex");
async function compareGuide(file) {
  const url = new URL("manual/" + file, endpoint);
  url.searchParams.set("edition", "public");
  url.searchParams.set("v", expected.slice(0, 16));
  const source = await readFile(new URL(file, guideRoot));
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, {
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(12000),
      });
      assert.equal(res.status, 200, file);
      if (file === "index.json") assert.deepEqual(await res.json(), index);
      else
        assert.equal(
          digest(new Uint8Array(await res.arrayBuffer())),
          digest(source),
          file,
        );
      return;
    } catch (error) {
      if (attempt === 3)
        throw new Error("Published manual failed validation: " + file, {
          cause: error,
        });
      await wait(2000 * attempt);
    }
  }
}
let nextFile = 0;
async function verifyQueue() {
  while (nextFile < files.length) await compareGuide(files[nextFile++]);
}
await Promise.all(Array.from({ length: 4 }, verifyQueue));
console.log("Verified live index, two PDF downloads and 24 illustrated pages.");
