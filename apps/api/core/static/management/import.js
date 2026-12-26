(() => {
  const form = document.querySelector("#book-upload");
  if (!form) return;
  const fr = form.lang === "fr";
  const tr = (en, french) => fr ? french : en;
  const { master, listed, currency, amount_minor: price } = form.elements;
  const title = form.elements.namedItem("title");
  const save = form.querySelector("button[type=submit]");
  const text = (id, value) => { document.getElementById(id).textContent = value; };
  const choose = document.getElementById("filename").textContent;
  const hint = document.getElementById("filesize").textContent;
  function refresh() {
    const cents = price.valueAsNumber;
    const valid = Number.isInteger(cents) && (cents === 0 || cents >= 100) && cents <= 99999999;
    const locked = form.dataset.mode === "members" && cents > 0;
    listed.disabled = locked;
    if (locked) listed.checked = false;
    price.setCustomValidity(valid ? "" : tr("Enter 0 or 100 to 99999999 cents.", "Indiquez 0 ou entre 100 et 99 999 999 centimes."));
    text("book-name", title.value.trim() || tr("Untitled book", "Livre sans titre"));
    text("book-price", !valid ? tr("Check the price", "Prix à vérifier") : cents === 0 ?
      tr("Free for members", "Gratuit pour les membres") :
      new Intl.NumberFormat(fr ? "fr-FR" : "en-US", {style:"currency", currency:currency.value || "EUR"}).format(cents / 100));
    text("visibility", listed.checked ? tr("Listed after import", "Visible après import") : tr("Private draft", "Brouillon privé"));
    save.textContent = listed.checked ? tr("Publish book", "Publier le livre") : tr("Save draft", "Enregistrer le brouillon");
  }
  function fileInfo() {
    const file = master.files[0];
    const error = file && (!/\.pdf$/i.test(file.name) || !file.size || file.size > 33554432)
      ? tr("Choose a non-empty PDF up to 32 MiB.", "Choisissez un PDF non vide de 32 Mio maximum.") : "";
    master.setCustomValidity(error);
    text("file-note", error);
    text("filename", file ? file.name : choose);
    text("filesize", file ? (file.size/1048576).toFixed(2) + tr(" MiB · Replace file"," Mio · Remplacer le fichier") : hint);
  }
  master.addEventListener("change", fileInfo);
  for (const event of ["dragenter","dragleave","drop"]) {
    master.addEventListener(event, () => master.parentElement.classList.toggle("drag", event === "dragenter"));
  }
  form.addEventListener("input", refresh);
  form.addEventListener("submit", event => {
    if (save.disabled) {event.preventDefault();return;}
    save.disabled = true;
    text("progress", tr("Uploading and checking PDF…", "Transfert et vérification du PDF…"));
  });
  window.addEventListener("pageshow", () => {
    save.disabled = !form.dataset.mode;
    text("progress", "");
    refresh();
    fileInfo();
  });
  refresh();
})();
