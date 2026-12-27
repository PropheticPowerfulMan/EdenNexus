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
    if (localStorage.getItem("eden-locale") === "fr") {
      root.lang = "fr";
      root.dataset.waitLocale = "true";
      setTimeout(() => delete root.dataset.waitLocale, 4000);
    }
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
    // A first click can precede React hydration on slow mobile devices.
    // Record only intent. No form fields or credentials are stored.
    if (!root.dataset.accessReady && event.target instanceof Element &&
        event.target.closest("[data-open-login]")) root.dataset.loginRequested = "true";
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
})();
// Independent of the routed page so a quick navigation cannot cancel feedback.
(() => {
  const reduced = matchMedia("(prefers-reduced-motion: reduce), (forced-colors: active)");
  function pulse(event) {
    if (event.button !== 0 || (event.type === "click" && event.detail !== 0) ||
        reduced.matches || document.documentElement.dataset.lowData === "true" ||
        !(event.target instanceof Element) || !Element.prototype.animate) return;
    const control = event.target.closest("button,a[href],summary,[role=button],input[type=submit],select");
    if (!control || control.matches(":disabled,[aria-disabled=true],.sidebar-scrim") || control.closest("[inert]")) return;
    const box = control.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const layer = document.createElement("span");
    layer.setAttribute("aria-hidden","true");
    layer.className = "uf-tap";
    Object.assign(layer.style, {
      position:"fixed", left:box.left+"px", top:box.top+"px", width:box.width+"px", height:box.height+"px",
      pointerEvents:"none", zIndex:"2147483645", overflow:"hidden", contain:"strict",
      borderRadius:getComputedStyle(control).borderRadius || "10px",
      boxShadow:"inset 0 0 0 2px #efc675, inset 0 0 14px #ebb24655"
    });
    const wave = document.createElement("span");
    const size = Math.hypot(box.width,box.height)*2;
    Object.assign(wave.style,{
      position:"absolute", width:size+"px", height:size+"px", borderRadius:"50%",
      background:"radial-gradient(circle, #ffdc8c44 25%, #e9af4faa 65%, #ffd686 72%, transparent 73%)",
      left:(event.type === "click" ? box.width/2 : event.clientX-box.left)-size/2+"px",
      top:(event.type === "click" ? box.height/2 : event.clientY-box.top)-size/2+"px"
    });
    layer.append(wave);
    document.body.append(layer);
    wave.animate([{transform:"scale(.02)"},{transform:"scale(1.45)"}],{duration:510,easing:"cubic-bezier(.2,.6,.3,1)"});
    const fade = layer.animate([{opacity:.95},{opacity:.8,offset:.35},{opacity:0}],{duration:510,fill:"forwards"});
    fade.onfinish = fade.oncancel = () => layer.remove();
    setTimeout(() => layer.remove(), 650);
  }
  document.addEventListener("pointerdown", pulse, {capture:true,passive:true});
  document.addEventListener("click", pulse, true);
})();`;
