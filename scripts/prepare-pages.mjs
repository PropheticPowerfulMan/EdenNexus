// Some Next.js exports nest route payloads while the browser requests dotted
// segment names. Keep the originals and provide equivalent names on static hosts.
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join, sep } from "node:path";
import { fileURLToPath } from "node:url";
const out = fileURLToPath(new URL("../apps/web/out/", import.meta.url));
const html = await readFile(join(out, "index.html"), "utf8");
if (!html.includes("/EdenNexus/_next/")) throw new Error("Build with EDEN_PAGES=true first.");
let count = 0;
for (const name of await readdir(out, { recursive: true })) {
  const parts = name.split(sep);
  const idx = parts.findIndex(part => part.startsWith("__next."));
  if (idx < 0 || idx === parts.length - 1 || !name.endsWith(".txt")) continue;
  const target = join(out,...parts.slice(0,idx),parts.slice(idx).join("."));
  const contents = await readFile(join(out,name));
  try {
    await writeFile(target, contents, {flag: "wx"});
    count++;
  } catch (error) {
    if (error.code !== "EEXIST" || !contents.equals(await readFile(target))) throw error;
  }
}
console.log("Static route aliases added:", count);
