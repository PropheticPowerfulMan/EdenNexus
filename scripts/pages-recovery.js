// Included and hashed before Next's scripts in the static Pages export.
// A broken cached chunk can prevent every React control from starting.
(() => {
  const scope = "__EDEN_PAGES_SCOPE__";
  const retried = new Set();
  let ready = false;
  let warning;
  function recover() {
    if (ready || warning) return;
    if (!document.body) {
      document.addEventListener("DOMContentLoaded", recover, { once: true });
      return;
    }
    let fr = navigator.language.startsWith("fr");
    try {
      const locale = localStorage.getItem("eden-locale");
      if (locale === "fr" || locale === "en") fr = locale === "fr";
    } catch {}
    warning = document.createElement("aside");
    warning.id = "eden-startup-recovery";
    warning.lang = fr ? "fr" : "en";
    warning.setAttribute("role", "alert");
    warning.style.cssText =
      "position:fixed;bottom:20px;left:50%;transform:translateX(-50%);width:min(94vw,540px);box-sizing:border-box;padding:18px;border:1px solid #c9a45c;border-radius:14px;background:#123d30;color:#fff;z-index:9999;text-align:center;font:16px/1.5 system-ui";
    warning.textContent = fr
      ? "UFALME Group tarde à démarrer. Vérifiez votre connexion puis réessayez."
      : "UFALME Group is taking longer to start. Check your connection and try again.";
    const button = document.createElement("button");
    button.type = "button";
    button.style.cssText =
      "display:block;margin:12px auto 0;padding:10px 22px;min-height:44px;font-weight:600;background:#f5f1e8;color:#0b1915;border-radius:8px;cursor:pointer";
    button.textContent = fr ? "Réessayer" : "Try again";
    button.addEventListener("click", () => location.reload());
    warning.append(button);
    document.body.append(warning);
  }
  function failed(event) {
    const original = event.target;
    if (ready || !(original instanceof HTMLScriptElement) || !original.src)
      return;
    const url = new URL(original.src);
    if (
      url.origin !== location.origin ||
      !url.pathname.startsWith(scope) ||
      !/^_next\/static\/chunks\/[\w./%-]+\.js$/.test(url.pathname.slice(scope.length))
    )
      return;
    if (url.searchParams.has("eden_retry")) return recover();
    if (retried.has(url.pathname)) return;
    retried.add(url.pathname);
    // A clone inherits the script's already-started state and may never run.
    const retry = document.createElement("script");
    for (const name of ["type", "integrity", "crossorigin", "referrerpolicy", "fetchpriority"]) {
      if (original.hasAttribute(name))
        retry.setAttribute(name, original.getAttribute(name));
    }
    retry.async = original.async;
    retry.defer = original.defer;
    retry.noModule = original.noModule;
    url.searchParams.set("eden_retry", String(Date.now()));
    retry.src = url.href;
    document.head.append(retry);
  }
  window.addEventListener("error", failed, true);
  const timeout = setTimeout(recover, 25000);
  document.addEventListener(
    "eden:ready",
    () => {
      ready = true;
      clearTimeout(timeout);
      window.removeEventListener("error", failed, true);
      warning?.remove();
    },
    { once: true },
  );
})();
