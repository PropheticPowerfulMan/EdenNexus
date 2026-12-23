// Run with `node scripts/generate-app-icons.mjs` after updating logo.svg.
// Sharp is available with the Next.js workspace installation.
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const asset = (name) => new URL("../apps/web/public/" + name, import.meta.url);
const logo = (await readFile(asset("logo.svg"), "utf8")).replaceAll("\r\n", "\n");
const mark = logo.match(/<svg [^>]*viewBox="0 0 516 563"[^>]*>([\s\S]+)<\/svg>/);
if (!mark) throw new Error("Review maskable icon geometry for the new logo.");

// Keep the upper tips of the UFALME monogram in the circular safe area.
// Keep the background full bleed so each platform can apply its own mask.
const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" role="img" aria-label="UFALME Group">
  <rect width="128" height="128" fill="#123D30"/>
  <g transform="translate(64 64) scale(0.133) translate(-258 -281.5)">${mark[1]}  </g>
</svg>
`;
await writeFile(asset("icon.svg"), icon);
for (const size of [192, 512]) {
  await sharp(Buffer.from(icon), { density: 288 })
    .resize(size, size)
    .png()
    .toFile(fileURLToPath(asset(`icon-${size}.png`)));
}
