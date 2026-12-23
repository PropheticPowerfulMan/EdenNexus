import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import sharp from "sharp";

const assets = new URL("../../apps/web/public/", import.meta.url);
const manifest = JSON.parse(await readFile(new URL("manifest.webmanifest", assets)));
assert.equal(manifest.name, "UFALME Group");
assert.equal(manifest.theme_color, "#123D30");
assert.equal(manifest.background_color, "#F5F1E8");
assert.equal(manifest.scope, "./");
assert.equal(manifest.start_url, "./");
assert.equal(manifest.display, "standalone");

const icon = await readFile(new URL("icon.svg", assets), "utf8");
const mark = await readFile(new URL("logo.svg", assets), "utf8");
assert.ok(icon.includes(mark.match(/<path [^>]+\/>/)[0]));
assert.ok(icon.includes("#123D30") && icon.includes("#EAC579"));

const tiles = [
  ["apple-touch-icon.png", 180, "apple"],
  ["favicon-32.png", 32, "favicon"],
];
for (const purpose of ["any", "maskable"]) {
  for (const size of [192, 512]) {
    const entry = manifest.icons.find((i) => i.purpose === purpose && i.sizes === size + "x" + size);
    const file = (purpose === "any" ? "icon" : "maskable") + "-" + size + ".png";
    assert.equal(entry?.src, "./" + file + "?v=ufalme-2");
    assert.equal(entry.type, "image/png");
    tiles.push([file, size, purpose]);
  }
}
for (const [file, size, purpose] of tiles) {
  const { data, info } = await sharp(await readFile(new URL(file, assets)))
    .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.equal(info.width, size);
  assert.equal(info.height, size);
  let gold = 0, emerald = 0;
  for (let i = 0; i < size * size; i++) {
    const at = 4 * i;
    if (purpose === "apple" || purpose === "maskable") assert.equal(data[at+3], 255);
    const rgb = data.readUIntBE(at, 3);
    if (rgb === 0xeac579) gold++;
    if (rgb === 0x123d30) emerald++;
    if (purpose === "maskable" && data[at] > 32) {
      const x = i % size + .5 - size / 2;
      const y = Math.floor(i / size) + .5 - size / 2;
      assert.ok(Math.hypot(x, y) <= size * .4, file + " cropped by circular mask");
    }
  }
  assert.ok(gold > size * size * .12 && emerald > size * size * .45, file);
}
console.log("UFALME monogram, palette, icon sizes and maskable margins verified");
