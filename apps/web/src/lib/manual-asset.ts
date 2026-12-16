import { isPages, publicPath } from "./base-path";

// Keep the index, both downloads and all illustrated pages on the same
// release, even when an installed browser still has the previous edition.
export function manualAsset(file: string) {
  const release = process.env.NEXT_PUBLIC_EDEN_VERSION;
  const suffix = isPages ? "?edition=public&v=" + release?.slice(0, 16) : "";
  return publicPath("/manual/" + file) + suffix;
}
