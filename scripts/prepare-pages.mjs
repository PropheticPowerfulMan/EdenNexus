// Some Next.js exports nest route payloads while the browser requests dotted
// segment names. Keep the originals and provide equivalent names on static hosts.
import {
  copyFile,
  readdir,
  readFile,
  unlink,
  writeFile,
} from "node:fs/promises";
import { createHash } from "node:crypto";
import { join, sep } from "node:path";
import { fileURLToPath } from "node:url";
const out = fileURLToPath(new URL("../apps/web/out/", import.meta.url));
const domain = process.env.EDEN_PAGES_DOMAIN || "";
if (domain && domain !== "ufalmegroup.com")
  throw new Error("EDEN_PAGES_DOMAIN must be empty or ufalmegroup.com");
const expectedScope = domain ? "/" : "/EdenNexus/";
const nextPrefix = expectedScope + "_next/";
const html = await readFile(join(out, "index.html"), "utf8");
if (!html.includes('src="' + nextPrefix))
  throw new Error("Build with EDEN_PAGES=true and the same EDEN_PAGES_DOMAIN first.");

// Tie each public worker's document requests to the same version as the UI.
const { app, version, scope } = JSON.parse(
  await readFile(join(out, "app-version.json"), "utf8"),
);
if (app !== "eden-nexus" || scope !== expectedScope || !/^[0-9a-f]{64}$/.test(version))
  throw new Error("Invalid public release manifest");
const workerPath = join(out, "sw.js");
const worker = await readFile(workerPath, "utf8");
const prepared = worker.replace("__EDEN_PAGES_RELEASE__", version);
if (!prepared.includes('const pagesRelease = "' + version + '"'))
  throw new Error("Worker and public manifest do not match");
await writeFile(workerPath, prepared);

// Replace only the exported guide assets. Keep Next's /manual route and the
// connected edition's source files in apps/web/public/manual intact.
const guides = fileURLToPath(
  new URL("../docs/user-guides/public/", import.meta.url),
);
const manual = join(out, "manual");
const index = JSON.parse(await readFile(join(guides, "index.json"), "utf8"));
for (const lang of ["en", "fr"]) {
  const { edition, pages, bytes } = index[lang];
  const pdf = "eden-nexus-" + lang + ".pdf";
  if (
    edition !== "public" ||
    !pages.length ||
    pages.length !== index.en.pages.length ||
    (await readFile(join(guides, pdf))).length !== bytes
  )
    throw new Error("Invalid public manual for " + lang);
  await copyFile(join(guides, pdf), join(manual, pdf));
  const destination = join(manual, lang);
  const files = new Set(pages.map((_, i) => i + 1 + ".webp"));
  for (const file of files)
    await copyFile(join(guides, lang, file), join(destination, file));
  for (const file of await readdir(destination)) {
    if (/^\d+\.webp$/.test(file) && !files.has(file))
      await unlink(join(destination, file));
  }
}
await copyFile(join(guides, "index.json"), join(manual, "index.json"));

let count = 0;
for (const name of await readdir(out, { recursive: true })) {
  const parts = name.split(sep);
  const idx = parts.findIndex((part) => part.startsWith("__next."));
  // Before a segment prefetch finishes, the App Router can ask for the full
  // route payload as manual.txt instead of manual/index.txt.
  const isIndex =
    parts.length > 1 && parts.at(-1) === "index.txt" && idx === -1;
  if (
    !isIndex &&
    (idx < 0 || idx === parts.length - 1 || !name.endsWith(".txt"))
  )
    continue;
  const target = isIndex
    ? join(out, ...parts.slice(0, -1)) + ".txt"
    : join(out, ...parts.slice(0, idx), parts.slice(idx).join("."));
  const contents = await readFile(join(out, name));
  try {
    await writeFile(target, contents, { flag: "wx" });
    count++;
  } catch (error) {
    if (error.code !== "EEXIST" || !contents.equals(await readFile(target)))
      throw error;
  }
}
console.log("Static route aliases added:", count);

// Pages cannot set per-response CSP headers. Hash inline Next.js bootstrap
// scripts in the final HTML and restrict all other assets to this project.
const recovery = (
  await readFile(new URL("./pages-recovery.js", import.meta.url), "utf8")
).replace(/\r\n?/g, "\n").replace("__EDEN_PAGES_SCOPE__", scope);
if (!recovery.includes('const scope = "' + scope + '"'))
  throw Error("Startup recovery and release scope do not match");
if (/<\/script/i.test(recovery)) throw Error("Unsafe startup recovery script");
let secured = 0;
for (const file of await readdir(out, { recursive: true })) {
  if (!file.endsWith(".html")) continue;
  const destination = join(out, file);
  let source = await readFile(destination, "utf8");
  if (source.includes('http-equiv="Content-Security-Policy"')) continue;
  if (source.includes(nextPrefix + "static/chunks/")) {
    source = source.replace(
      /<head>(?:\s*<meta\s+charset=[^>]+>)?/i,
      (head) => head + "<script>" + recovery + "</script>",
    );
  }
  const hashes = new Set();
  for (const match of source.matchAll(
    /<script\b([^>]*)>([\s\S]*?)<\/script>/gi,
  )) {
    const src = match[1].match(/\bsrc\s*=\s*["']([^"']+)["']/i);
    if (src) {
      if (!src[1].startsWith(nextPrefix) && src[1] !== "./offline.js")
        throw new Error("Unapproved public script in " + file);
      continue;
    }
    const code = match[2].replace(/\r\n?/g, "\n");
    if (code.trim())
      hashes.add(
        "'sha256-" + createHash("sha256").update(code).digest("base64") + "'",
      );
  }
  const policy = [
    "default-src 'none'",
    "base-uri 'none'",
    "object-src 'none'",
    "form-action 'none'",
    "script-src 'self' " + [...hashes].join(" "),
    "script-src-attr 'none'",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self'",
    "img-src 'self' data: blob:",
    "connect-src 'self'",
    "worker-src 'self'",
    "manifest-src 'self'",
    "media-src 'self' blob:",
  ].join("; ");
  const meta =
    '<meta http-equiv="Content-Security-Policy" content="' +
    policy +
    '"><meta name="referrer" content="no-referrer">';
  // The encoding declaration must stay within the first 1024 bytes.
  const result = source.replace(
    /<head>(?:\s*<meta\s+charset=[^>]+>)?/i,
    (head) => head + meta,
  );
  if (result === source) throw new Error("Missing head in " + file);
  await writeFile(destination, result);
  secured++;
}
console.log("Static documents with script policies:", secured);
