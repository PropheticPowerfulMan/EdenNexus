(() => {
  const search = document.getElementById("find-tool");
  if (!search) return;
  const cards = [...document.querySelectorAll("#work-links a")];
  const normalize = value => value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const terms = cards.map(card => normalize(card.innerText));
  function filter() {
    const words = normalize(search.value.trim()).split(/\s+/);
    cards.forEach((card, i) => { card.hidden = !words.every(word => terms[i].includes(word)); });
    document.getElementById("no-tool").hidden = cards.some(card => !card.hidden);
  }
  search.parentElement.hidden = false;
  search.addEventListener("input", filter);
  search.addEventListener("keydown", event => {
    if (event.key === "Escape") {search.value = "";filter();}
  });
  search.addEventListener("keydown", event => {
    if (event.key === "Enter" && cards.filter(card => !card.hidden).length === 1) {
      event.preventDefault();
      cards.find(card => !card.hidden).click();
    }
  });
  document.addEventListener("keydown", event => {
    if (event.key !== "/" || event.ctrlKey || event.altKey || event.metaKey ||
        event.target.closest("input,select,textarea,[contenteditable]") ||
        document.querySelector("dialog[open],.uf-drawer")) return;
    event.preventDefault();
    search.focus();
  });
  function reveal() {
    const panel = document.getElementById(location.hash.slice(1));
    if (panel?.matches("details.uf-all")) panel.open = true;
  }
  document.querySelectorAll('.desk-tabs a[href^="#"]').forEach(link => {
    link.addEventListener("click", () => {
      if (link.hash === "#workspace") search.focus({preventScroll:true});
      const panel = document.getElementById(link.hash.slice(1));
      if (panel?.matches("details.uf-all")) panel.open = true;
    });
  });
  window.addEventListener("hashchange", reveal);
  window.addEventListener("pageshow", filter);
  reveal();
  filter();
})();

// Capture only this document's native PWA prompt. No installation or tracking
// data is written to browser storage or sent to the server.
(() => {
  const launch = document.querySelector("#uf-install");
  if (!launch) return;
  const sheet = document.querySelector("#uf-install-help");
  const fr = document.documentElement.lang.startsWith("fr");
  let prompt;
  let installed = navigator.standalone || matchMedia("(display-mode: standalone), (display-mode: window-controls-overlay)").matches;
  function update() {
    launch.querySelector("span").textContent = installed ? (fr ? "Installée" : "Installed") : (fr ? "Installer" : "Install");
    launch.title = installed ? (fr ? "UFALME Group est installée" : "UFALME Group is installed") : (fr ? "Installer UFALME Group" : "Install UFALME Group");
    launch.setAttribute("aria-label", launch.title);
  }
  update();
  window.addEventListener("beforeinstallprompt", event => {
    if (!installed && typeof event.prompt === "function") {
      event.preventDefault();
      prompt = event;
    }
  });
  window.addEventListener("appinstalled", () => { installed = true; prompt = undefined; update(); sheet.close(); });
  launch.addEventListener("click", async () => {
    if (prompt && !installed) {
      const request = prompt;
      prompt = undefined;
      launch.disabled = true;
      try {
        const result = await request.prompt() || await request.userChoice;
        if (result?.outcome === "accepted") return;
      } catch { /* The manual steps remain available. */ }
      finally { launch.disabled = false; }
    }
    const safari = /iPad|iPhone|iPod|Macintosh/.test(navigator.userAgent) && !/Chrome/.test(navigator.userAgent);
    sheet.querySelector("h2").textContent = launch.title;
    sheet.querySelector("p").textContent = installed
      ? (fr ? "Vous utilisez déjà l’application UFALME Group." : "You are already using the UFALME Group app.")
      : safari
        ? (fr ? "Sur iPhone ou iPad, ouvrez Partager puis Sur l’écran d’accueil. Sur Mac, choisissez Fichier puis Ajouter au Dock." : "On iPhone or iPad, choose Share then Add to Home Screen. On Mac, choose File then Add to Dock.")
        : (fr ? "Dans le menu de votre navigateur, choisissez Installer l’application ou Ajouter à l’écran d’accueil. Si l’option est absente, vérifiez si UFALME Group est déjà installée." : "In your browser menu choose Install app or Add to home screen. If unavailable, check whether UFALME Group is already installed.");
    sheet.showModal();
  });
})();
