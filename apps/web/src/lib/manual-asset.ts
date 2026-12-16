import { isPages, publicPath } from "./base-path";

// A browser may still have the connected edition at the original Pages URLs.
export function manualAsset(file: string) {
  return publicPath("/manual/" + file) + (isPages ? "?edition=public" : "");
}
