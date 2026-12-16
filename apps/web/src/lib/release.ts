import { isPages, publicPath } from "./base-path";

export const currentVersion = process.env.NEXT_PUBLIC_EDEN_VERSION;
const scope = publicPath("/");
const activation = { type: "EDEN_ACTIVATE" };
export const acceptedKey = "eden:accepted-release:" + scope;
const pendingKey = "eden:requested-release:" + scope;

// A newly loaded bundle may already match the server after a cold start.
// Keep the last confirmed release independent from both. Never let a stale
// bundle write over a newer confirmation from another tab.
export function needsUpdate(server: string, refreshed?: string) {
  if (server !== currentVersion) return true;
  try {
    const saved = localStorage.getItem(acceptedKey);
    if (saved === server) return false;
    const { edenWorker, edenReturning } = document.documentElement.dataset;
    const legacy =
      edenWorker === publicPath("/sw.js") ||
      (isPages && edenReturning === "true") ||
      matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    const confirmed = refreshed === server;
    if (confirmed || (saved === null && !legacy)) {
      localStorage.setItem(acceptedKey, server);
      return false;
    }
    if (saved === null) localStorage.setItem(acceptedKey, "legacy");
    return true;
  } catch {
    // Storage may be disabled. Live version checks must continue without a loop.
    return false;
  }
}

export async function readVersion(signal: AbortSignal): Promise<string | null> {
  const url = new URL(publicPath("/app-version.json"), location.origin);
  url.searchParams.set("check", String(Date.now()));
  const response = await fetch(url, {
    cache: "no-store",
    mode: "same-origin",
    credentials: "omit",
    redirect: "error",
    signal,
  });
  if (!response.ok) return null;
  const data = await response.json();
  return data?.app === "eden-nexus" &&
    data.scope === scope &&
    typeof data.version === "string" &&
    /^[0-9a-f]{64}$/.test(data.version)
    ? data.version
    : null;
}

// Never alter another app's registration on a shared GitHub Pages origin.
export async function updateWorker() {
  if (!("serviceWorker" in navigator)) return;
  const deadline = AbortSignal.timeout(20000);
  await Promise.race([
    activateWorker(deadline),
    new Promise<never>((_, reject) =>
      deadline.addEventListener(
        "abort",
        () => reject(new Error("Worker update timed out")),
        { once: true },
      ),
    ),
  ]);
}

async function activateWorker(deadline: AbortSignal) {
  const url = new URL(scope, location.origin);
  const registration = await navigator.serviceWorker.getRegistration(url.href);
  deadline.throwIfAborted();
  const script = new URL("sw.js", url).href;
  if (
    registration?.scope !== url.href ||
    registration.active?.scriptURL !== script
  )
    return;
  await registration.update();
  deadline.throwIfAborted();
  const worker = registration.waiting || registration.installing;
  if (!worker || worker.scriptURL !== script) return;
  await new Promise<void>((resolve, reject) => {
    const timeout = window.setTimeout(() => finish(false), 12000);
    function finish(ok: boolean) {
      clearTimeout(timeout);
      deadline.removeEventListener("abort", abort);
      worker?.removeEventListener("statechange", check);
      if (ok) resolve();
      else reject(new Error("Worker activation failed"));
    }
    function abort() {
      finish(false);
    }
    function check() {
      switch (worker?.state) {
        case "installed":
          worker.postMessage(activation);
          break;
        case "activated":
          finish(true);
          break;
        case "redundant":
          finish(false);
          break;
      }
    }
    worker.addEventListener("statechange", check);
    deadline.addEventListener("abort", abort, { once: true });
    check();
  });
}

const refreshKey = "__eden_refresh";
export function reloadVersion(version: string) {
  const url = new URL(location.href);
  const request = version + "-" + Date.now();
  try {
    sessionStorage.setItem(pendingKey, request);
  } catch {}
  url.searchParams.set(refreshKey, request);
  location.replace(url.href);
}

// Strip our cache-buster without disturbing the router, query or fragment.
export function consumeRefresh() {
  const url = new URL(location.href);
  const requested = url.searchParams.get(refreshKey);
  if (!requested) return;
  url.searchParams.delete(refreshKey);
  history.replaceState(history.state, "", url.href);
  // A copied URL cannot confirm a release. Only consume a recent intent
  // from this tab, including the version-only marker from the previous build.
  if (!/^[0-9a-f]{64}-\d{13}$/.test(requested)) return;
  const version = requested.slice(0, 64);
  const age = Date.now() - Number(requested.slice(65));
  try {
    const pending = sessionStorage.getItem(pendingKey);
    if (pending !== requested && pending !== version) return;
    sessionStorage.removeItem(pendingKey);
    if (age >= 0 && age < 10 * 60_000) return version;
  } catch {
    // A disabled storage area cannot provide a durable confirmation.
  }
}
