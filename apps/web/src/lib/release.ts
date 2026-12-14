import { publicPath } from "./base-path";

export const currentVersion = process.env.NEXT_PUBLIC_EDEN_VERSION;
const scope = publicPath("/");
const activation = { type: "EDEN_ACTIVATE" };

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
  const url = new URL(scope, location.origin);
  const registration = await navigator.serviceWorker.getRegistration(url.href);
  const script = new URL("sw.js", url).href;
  if (
    registration?.scope !== url.href ||
    registration.active?.scriptURL !== script
  )
    return;
  await registration.update();
  const worker = registration.waiting || registration.installing;
  if (!worker || worker.scriptURL !== script) return;
  await new Promise<void>((resolve, reject) => {
    const timeout = window.setTimeout(() => finish(false), 12000);
    function finish(ok: boolean) {
      clearTimeout(timeout);
      worker?.removeEventListener("statechange", check);
      if (ok) resolve();
      else reject(new Error("Worker activation failed"));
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
    check();
  });
}

const refreshKey = "__eden_refresh";
export function reloadVersion(version: string) {
  const url = new URL(location.href);
  url.searchParams.set(refreshKey, version + "-" + Date.now());
  location.replace(url.href);
}

// Strip our cache-buster without disturbing the router, query or fragment.
export function consumeRefresh() {
  const url = new URL(location.href);
  const requested = url.searchParams.get(refreshKey);
  if (!requested || !/^[0-9a-f]{64}-\d+$/.test(requested)) return;
  url.searchParams.delete(refreshKey);
  history.replaceState(history.state, "", url.href);
  return requested.slice(0, 64);
}
