import type { NextConfig } from "next";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const pages = process.env.EDEN_PAGES === "true";
const pagesDomain = process.env.EDEN_PAGES_DOMAIN || "";
if (pages && pagesDomain && pagesDomain !== "ufalmegroup.com") {
  throw new Error("EDEN_PAGES_DOMAIN must be empty or ufalmegroup.com");
}
// Both static editions must retain the public-only feature set, even at /.
const basePath = pages && !pagesDomain ? "/EdenNexus" : "";

// Next inlines this value in both the browser bundle and the static GET route.
// Local and Docker builds have no commit metadata, so hash their web inputs.
function releaseVersion(): string {
  const hash = createHash("sha256").update(`eden-nexus:${basePath}/\n`);
  const commit = process.env.GITHUB_SHA;
  if (commit && /^[a-f0-9]{40}$/i.test(commit)) {
    return hash.update(commit.toLowerCase()).digest("hex");
  }

  const files = [
    "../../package-lock.json",
    "package.json",
    "next.config.ts",
    "postcss.config.mjs",
    "tsconfig.json",
  ];
  for (const root of ["src", "public"]) {
    for (const entry of readdirSync(root, {
      recursive: true,
      withFileTypes: true,
    })) {
      if (entry.isFile() && !entry.name.startsWith(".")) {
        files.push(
          path.join(entry.parentPath, entry.name).split(path.sep).join("/"),
        );
      }
    }
  }
  for (const file of files.sort()) {
    const contents = readFileSync(file);
    hash.update(JSON.stringify([file, contents.length])).update(contents);
  }
  return hash.digest("hex");
}

const nextConfig: NextConfig = {
  skipTrailingSlashRedirect: true,
  devIndicators: false,
  output: pages ? "export" : "standalone",
  trailingSlash: pages,
  basePath,
  env: {
    NEXT_PUBLIC_EDEN_PAGES: String(pages),
    NEXT_PUBLIC_BASE_PATH: basePath,
    NEXT_PUBLIC_EDEN_VERSION: releaseVersion(),
  },
  outputFileTracingRoot: path.join(process.cwd(), "../.."),
  poweredByHeader: false,
  ...(pages
    ? {}
    : {
        async rewrites() {
          return [
            {
              source: "/api/v1/editorial/:kind/:image.webp",
              destination: `${process.env.API_INTERNAL_URL || "http://127.0.0.1:8000"}/api/v1/editorial/:kind/:image.webp`,
            },
            {
              source: "/api/:path*",
              destination: `${process.env.API_INTERNAL_URL || "http://127.0.0.1:8000"}/api/:path*/`,
            },
          ];
        },
        async headers() {
          return [
            {
              source: "/:path*",
              headers: [
                { key: "X-Content-Type-Options", value: "nosniff" },
                {
                  key: "Referrer-Policy",
                  value: "strict-origin-when-cross-origin",
                },
                { key: "X-Frame-Options", value: "DENY" },
                {
                  key: "Permissions-Policy",
                  value: "camera=(), microphone=(), geolocation=()",
                },
                {
                  key: "Content-Security-Policy",
                  value:
                    "default-src 'self'; script-src 'self' 'unsafe-inline'" +
                    (process.env.NODE_ENV === "development"
                      ? " 'unsafe-eval'"
                      : "") +
                    "; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' blob:; font-src 'self'; connect-src 'self'" +
                    (process.env.NODE_ENV === "development" ? " ws:" : "") +
                    "; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
                },
              ],
            },
          ];
        },
      }),
};
export default nextConfig;
