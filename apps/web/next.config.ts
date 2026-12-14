import type { NextConfig } from "next";
import path from "node:path";
const pages = process.env.EDEN_PAGES === "true";
const basePath = pages ? "/EdenNexus" : "";
const nextConfig: NextConfig = {
  skipTrailingSlashRedirect: true,
  devIndicators: false,
  output: pages ? "export" : "standalone",
  trailingSlash: pages,
  basePath,
  env: {
    NEXT_PUBLIC_EDEN_PAGES: String(pages),
    NEXT_PUBLIC_BASE_PATH: basePath,
  },
  outputFileTracingRoot: path.join(process.cwd(), "../.."),
  poweredByHeader: false,
  ...(pages
    ? {}
    : {
        async rewrites() {
          return [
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
