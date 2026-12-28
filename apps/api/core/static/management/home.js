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
