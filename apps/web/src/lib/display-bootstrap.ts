// Constant first-party script, without user input. Set preferences before
// first paint and handle display controls independently of Next.js hydration.
export const displayBootstrap = `(() => {
  const root = document.documentElement;
  // Read these before React saves defaults or registers a first-time worker.
  try {
    const controller = navigator.serviceWorker?.controller;
    if (controller) root.dataset.edenWorker = new URL(controller.scriptURL).pathname;
  } catch {}
  try {
    if (["en", "fr"].includes(localStorage.getItem("eden-locale")))
      root.dataset.edenReturning = "true";
  } catch {}
  const options = {
    theme: ["eden-theme", "light", "dark"],
    lowData: ["eden-low-data", "false", "true"],
    sidebar: ["eden-sidebar", "visible", "compact"]
  };
  for (const [key, [storage, off, on]] of Object.entries(options)) {
    let value = key === "theme" ? on : off;
    try { const saved = localStorage.getItem(storage); if (saved === off) value = off; else if (saved === on || (key === "sidebar" && saved === "hidden")) value = on; } catch {}
    root.dataset[key] = value;
  }
  function syncTheme() {
    try {
      const choice = localStorage.getItem("eden-theme") === "light" ? "light" : "dark";
      if (root.dataset.theme !== choice) {
        root.dataset.theme = choice;
        document.dispatchEvent(new Event("eden:display"));
      }
    } catch {}
  }
  window.addEventListener("pageshow", syncTheme);
  window.addEventListener("storage", event => { if (event.key === "eden-theme") syncTheme(); });
  document.addEventListener("click", event => {
    const button = event.target instanceof Element && event.target.closest("button[data-eden-setting]");
    if (!button || button.disabled) return;
    const key = button.dataset.edenSetting;
    if (!Object.hasOwn(options, key)) return;
    const [storage, off, on] = options[key];
    const value = root.dataset[key] === on ? off : on;
    root.dataset[key] = value;
    document.dispatchEvent(new Event("eden:display"));
    try { localStorage.setItem(storage, value); } catch {}
  }, true);
})();`;
