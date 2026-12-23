// Run with `node scripts/generate-app-icons.mjs` after updating logo.svg.
// Sharp is available with the Next.js workspace installation.
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const asset = (name) => new URL("../apps/web/public/" + name, import.meta.url);
const logo = (await readFile(asset("logo.svg"), "utf8")).replaceAll("\r\n", "\n");
const mark = logo.match(/<svg [^>]*viewBox="0 0 516 563"[^>]*>([\s\S]+)<\/svg>/);
if (!mark) throw new Error("Review maskable icon geometry for the new logo.");

// Keep the same mark and colours as the site. The maskable variant needs extra
// space at the top to keep both tips inside Android's circular safe area.
function tile(scale, centerY, radius) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" role="img" aria-label="UFALME Group">
  <rect width="128" height="128" rx="${radius}" fill="#123D30"/>
  <g transform="translate(64 ${centerY}) scale(${scale}) translate(-258 -281.5)">${mark[1]}  </g>
</svg>
`;
}
const icon = tile(0.164, 65, 27);
const apple = tile(0.164, 65, 0);
const maskable = tile(0.138, 68, 0);
await writeFile(asset("icon.svg"), icon);
for (const [file, size, source] of [
  ["favicon-32.png", 32, icon],
  ["apple-touch-icon.png", 180, apple],
  ["icon-192.png", 192, icon],
  ["icon-512.png", 512, icon],
  ["maskable-192.png", 192, maskable],
  ["maskable-512.png", 512, maskable],
]) {
  let image = sharp(Buffer.from(source), { density: 576 })
    .resize(size, size)
  if (source !== icon) image = image.removeAlpha();
  await image.png().toFile(fileURLToPath(asset(file)));
}
