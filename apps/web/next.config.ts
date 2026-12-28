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
  // A dashboard-only release must also reach returning PWA users. This
  // mirrors the build-stage allowlist without tracing admin files into Next.
  if (!pages) {
    for (const [directory, pattern] of [
      ["../api/templates/admin", /\.html$/],
      ["../api/core/templates/management", /\.html$/],
      ["../api/core/static/management", /\.(css|js|svg)$/],
    ] as const) {
      for (const entry of readdirSync(directory, { withFileTypes: true })) {
        if (entry.isFile() && pattern.test(entry.name) && !entry.name.startsWith("."))
          files.push(directory + "/" + entry.name);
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
          const api = (process.env.API_INTERNAL_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");
          // Local next dev has no Nginx. Keep the browser on its existing
          // session origin, and never forward administration to a remote API.
          const localAdmin = process.env.NODE_ENV === "development" &&
            ["http://127.0.0.1:8000", "http://localhost:8000"].includes(api);
          const adminRoutes = localAdmin ? [
            { source: "/admin", destination: api + "/admin/" },
            // The captured suffix includes Django's final slash where present.
            // Protected guide illustrations end in .webp and have no slash.
            { source: "/admin/:path(.*)", destination: api + "/admin/:path" },
            {
              source: "/static/:folder(admin|management)/:path+",
              destination: api + "/static/:folder/:path+",
            },
          ].map((route) => ({
            ...route,
            has: [{ type: "header" as const, key: "host", value: "(?:127\\.0\\.0\\.1|localhost):3000" }],
          })) : [];
          return [
            ...adminRoutes,
            {
              source: "/api/v1/editorial/:kind/:image.webp",
              destination: api + "/api/v1/editorial/:kind/:image.webp",
            },
            {
              source: "/api/:path*",
              destination: api + "/api/:path*/",
            },
          ];
        },
        async headers() {
          return [
            {
              source: "/:file(app-version\\.json|sw\\.js)",
              headers: [{ key: "Cache-Control", value: "no-store, max-age=0" }],
            },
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
