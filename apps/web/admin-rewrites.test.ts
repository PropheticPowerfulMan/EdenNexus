import { afterEach, expect, it, vi } from "vitest";
import { buildCustomRoute } from "next/dist/server/lib/router-utils/filesystem";
import {
  matchHas,
  prepareDestination,
} from "next/dist/shared/lib/router/utils/prepare-destination";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

// Use the installed Next router to exercise matching and interpolation without
// opening a listening port or making a request to Django.
async function loadRoutes(mode = "development", domain?: string) {
  vi.stubEnv("NODE_ENV", mode);
  vi.stubEnv("EDEN_PAGES", String(domain !== undefined));
  vi.stubEnv("EDEN_PAGES_DOMAIN", domain ?? "");
  vi.stubEnv("GITHUB_SHA", "a".repeat(40));
  vi.resetModules();
  const config = (await import("./next.config")).default;
  const rules = (await config.rewrites?.()) ?? [];
  if (!Array.isArray(rules)) throw new Error("Expected ordered rewrites");
  return rules.map((rule) => buildCustomRoute("rewrite", rule));
}

function resolveRoute(
  routes: Awaited<ReturnType<typeof loadRoutes>>,
  pathname: string,
  host = "127.0.0.1:3000",
  query: Record<string, string> = {},
) {
  for (const route of routes) {
    const params = route.match(pathname);
    if (!params) continue;
    const matches = matchHas({ headers: { host } }, query, route.has, route.missing);
    if (!matches) continue;
    return prepareDestination({
      destination: route.destination,
      params: { ...params, ...matches },
      query,
      appendParamsToQuery: true,
    }).parsedDestination;
  }
}

it("keeps Django directory slashes and serves protected pages and static files verbatim", async () => {
  vi.stubEnv("API_INTERNAL_URL", undefined);
  const routes = await loadRoutes();
  expect(resolveRoute(routes, "/admin")?.pathname).toBe("/admin/");
  for (const pathname of [
    "/admin/",
    "/admin/jsi18n/",
    "/admin/editorial/homepage/1/change/",
    "/admin/management-guide/fr/",
    "/admin/management-guide/en/download/",
    "/admin/management-guide/fr/page/1.webp",
    "/static/admin/css/base.css",
    "/static/management/desk.css",
    "/static/management/guide.css",
    "/static/management/ufalme.svg",
  ]) {
    expect(resolveRoute(routes, pathname)).toMatchObject({
      hostname: "127.0.0.1", port: "8000", pathname, query: {},
    });
  }
  const query = { next: "/admin/management-guide/fr/" };
  expect(resolveRoute(routes, "/admin/login/", "localhost:3000", query))
    .toMatchObject({ pathname: "/admin/login/", query });
});

it("limits the development bridge to the local web and API origins", async () => {
  vi.stubEnv("API_INTERNAL_URL", "http://localhost:8000/");
  const routes = await loadRoutes();
  expect(resolveRoute(routes, "/admin/")?.hostname).toBe("localhost");
  expect(resolveRoute(routes, "/static/unrelated/file.css")).toBeUndefined();
  for (const path of ["/admin/", "/static/management/desk.css"]) {
    expect(resolveRoute(routes, path, "example.test:3000")).toBeUndefined();
    expect(resolveRoute(routes, path, "127.0.0.1:8001")).toBeUndefined();
  }
  vi.stubEnv("API_INTERNAL_URL", "http://api:8000");
  expect(resolveRoute(await loadRoutes(), "/admin/")).toBeUndefined();
});

it("keeps production admin routing at the ingress and all rewrites out of Pages", async () => {
  vi.stubEnv("API_INTERNAL_URL", undefined);
  const routes = await loadRoutes("production");
  expect(resolveRoute(routes, "/admin/")).toBeUndefined();
  expect(resolveRoute(routes, "/static/admin/css/base.css")).toBeUndefined();
  expect(resolveRoute(routes, "/api/v1/health/")?.pathname).toBe("/api/v1/health/");
  expect(resolveRoute(routes, "/api/v1/editorial/hero/abc.webp")?.pathname)
    .toBe("/api/v1/editorial/hero/abc.webp");
  for (const domain of ["", "ufalmegroup.com"]) {
    expect(await loadRoutes("development", domain)).toEqual([]);
  }
});
