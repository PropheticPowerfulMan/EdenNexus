// Confirm the actual Pages release, independently of the workflow's deployment status.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";
import { verifyPublicGuide } from "./navigation.mjs";
import { site, scope } from "./target.mjs";

const commit = process.argv[2] || process.env.GITHUB_SHA;
assert.match(commit, /^[a-f0-9]{40}$/, "Pass the full deployment commit");
const expected = createHash("sha256")
  .update("eden-nexus:" + scope + "\n" + commit)
  .digest("hex");
const endpoint = new URL("app-version.json", site);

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
  verifyPublicGuide(edition, lang);
  files.push("eden-nexus-" + lang + ".pdf");
  for (const n of edition.pages.keys())
    files.push(lang + "/" + (n + 1) + ".webp");
}
const digest = (data) => createHash("sha256").update(data).digest("hex");
const publicRoot = new URL("../../apps/web/public/", import.meta.url);
const manifest = JSON.parse(await readFile(new URL("manifest.webmanifest", publicRoot)));
const icons = [
  ...manifest.icons.map(({ src }) => src),
  "apple-touch-icon.png?v=ufalme-2",
  "favicon-32.png?v=ufalme-2",
  "icon.svg?v=ufalme-2",
];
const manifestURL = new URL("manifest.webmanifest", site);
manifestURL.searchParams.set("check", expected.slice(0, 16));
const metadata = await fetch(manifestURL, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000) });
assert.equal(metadata.status, 200);
assert.deepEqual(await metadata.json(), manifest);
for (const src of icons) {
  const url = new URL(src, site);
  assert.ok(url.href.startsWith(site));
  const resource = await fetch(url, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000) });
  assert.equal(resource.status, 200, src);
  const source = await readFile(new URL(src.split("?")[0], publicRoot));
  assert.equal(digest(new Uint8Array(await resource.arrayBuffer())), digest(source), src);
}
console.log("Verified live UFALME manifest and all seven icon assets");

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
        signal: AbortSignal.timeout(file.endsWith(".pdf") ? 45000 : 12000),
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
console.log("Verified live index, two PDF downloads and 36 illustrated pages.");
