(() => {
  "use strict";
  const root = document.documentElement;
  const toggle = document.querySelector("[data-uf-menu]");
  const menu = document.getElementById("uf-sidebar");
  if (!menu || !toggle) return;
  const fr = root.lang.startsWith("fr");
  const switcher = document.getElementById("uf-locale");
  const changed = el => {
    if (el.disabled) return false;
    if (el.type === "file") return el.files.length > 0;
    if (el.matches("input[type=checkbox],input[type=radio]")) return el.checked !== el.defaultChecked;
    if (el.matches("select")) return [...el.options].some(o => o.defaultSelected) && [...el.options].some(o => o.selected !== o.defaultSelected);
    return el.value !== el.defaultValue;
  };
  switcher.addEventListener("submit", event => {
    if ([...document.querySelectorAll("#content form input:not([type=hidden],[type=submit],[type=button]),#content form textarea,#content form select")].some(changed) &&
        !confirm(fr ? "Changer de langue effacera les modifications non enregistrées. Continuer ?" : "Changing language will discard unsaved edits. Continue?")) event.preventDefault();
  });
  document.querySelectorAll("img[data-self-photo]").forEach(image => {
    if (image.complete && !image.naturalWidth) image.remove();
    else image.addEventListener("error", () => image.remove());
  });
  const mobile = matchMedia("(max-width: 840px)");
  const close = document.getElementById("uf-close");
  const scrim = document.querySelector(".uf-scrim");
  const content = document.querySelectorAll("#header, #main, #container > nav, #footer");
  const key = "ufalme:admin-rail";
  let rail = false;
  let drawer = false;
  try { rail = localStorage.getItem(key) === "compact"; } catch {}
  function draw(open = false) {
    drawer = mobile.matches && open;
    root.classList.toggle("uf-rail", !mobile.matches && rail);
    root.classList.toggle("uf-drawer", drawer);
    scrim.hidden = !drawer;
    menu.inert = mobile.matches && !drawer;
    content.forEach(node => { node.inert = drawer; });
    const expanded = mobile.matches ? drawer : !rail;
    toggle.setAttribute("aria-expanded", String(expanded));
    toggle.title = expanded ? (fr ? "Réduire le menu" : "Collapse menu") : (fr ? "Ouvrir le menu" : "Expand menu");
    if (drawer) {
      menu.setAttribute("role", "dialog");
      menu.setAttribute("aria-modal", "true");
      close.focus({preventScroll:true});
    } else {
      menu.removeAttribute("role");
      menu.removeAttribute("aria-modal");
    }
  }
  function dismiss() { draw(); toggle.focus({preventScroll:true}); }
  toggle.addEventListener("click", () => {
    if (mobile.matches) return draw(!drawer);
    rail = !rail;
    try { localStorage.setItem(key, rail ? "compact" : "full"); } catch {}
    draw();
  });
  close.addEventListener("click", dismiss);
  scrim.addEventListener("click", dismiss);
  mobile.addEventListener("change", () => draw());
  menu.addEventListener("keydown", event => {
    if (!drawer) return;
    if (event.key === "Escape") { event.preventDefault(); dismiss(); }
    if (event.key !== "Tab") return;
    const targets = [...menu.querySelectorAll("a[href],button:not([hidden]):enabled")];
    const first = targets[0], last = targets.at(-1);
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault(); last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault(); first.focus();
    }
  });
  function currentAnchor(hash) {
    if (!document.querySelector(".uf-home")) return;
    const anchors = [...menu.querySelectorAll("a[href^='#']")];
    const active = anchors.find(a => a.hash === hash) || menu.querySelector("nav a");
    menu.querySelectorAll("nav a").forEach(a => {
      if (a === active) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
  }
  menu.addEventListener("click", event => {
    const link = event.target.closest("a[href]");
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (drawer) dismiss();
    if (link.getAttribute("href").startsWith("#")) {
      const target = document.getElementById(link.hash.slice(1));
      if (target?.matches("details")) target.open = true;
      if (target) {
        target.tabIndex = -1;
        target.focus({preventScroll:true});
      }
      currentAnchor(link.hash);
    }
  });
  draw();
  currentAnchor(location.hash);
  window.addEventListener("hashchange", () => currentAnchor(location.hash));
  window.addEventListener("pageshow", () => draw());

  const button = document.getElementById("uf-check");
  const note = document.getElementById("uf-status");
  const modal = document.getElementById("uf-update");
  const home = document.body.classList.contains("uf-home");
  let busy = false, timer;
  const inform = (message, permanent = false) => {
    clearTimeout(timer);
    note.hidden = false;
    note.textContent = message;
    if (!permanent) timer = setTimeout(() => { note.hidden = true; }, 5200);
  };
  async function check(manual = false) {
    if (busy || document.hidden || modal.open) return;
    if (manual && drawer) dismiss();
    busy = true;
    button.setAttribute("aria-busy","true");
    if (manual) inform(fr ? "Vérification de la gestion…" : "Checking site management…");
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch(button.dataset.endpoint, {
        credentials:"same-origin", mode:"same-origin", cache:"no-store", redirect:"error", signal:controller.signal
      });
      if (!response.ok) throw new Error("Unavailable");
      const { revision } = await response.json();
      if (!/^[a-f0-9]{16}$/.test(revision)) throw new Error("Invalid version");
      if (revision === button.dataset.rev) {
        if (manual) inform((fr ? "Gestion à jour · " : "Management up to date · ") + revision.slice(0,8));
      } else if (home) {
        if (drawer) dismiss();
        note.hidden = true;
        modal.showModal();
      } else {
        // Never replace an editor or an in-progress PDF upload.
        inform(fr ? "Nouvelle version disponible. Enregistrez votre travail puis actualisez la page." :
          "New version available. Save your work, then reload this page.", true);
      }
    } catch {
      if (manual) inform(fr ? "Vérification impossible. Vérifiez votre connexion et votre session." : "Cannot check. Check your connection and session.");
    } finally {
      clearTimeout(timeout);
      busy = false;
      button.removeAttribute("aria-busy");
    }
  }
  button.hidden = false;
  button.addEventListener("click", () => check(true));
  modal.addEventListener("cancel", event => event.preventDefault());
  modal.querySelector("button").addEventListener("click", () => location.reload());
  window.addEventListener("pageshow", event => { if (event.persisted) check(); });
  document.addEventListener("visibilitychange", () => check());
  window.addEventListener("online", () => check());
  if (home) setInterval(check, 60000);
})();
