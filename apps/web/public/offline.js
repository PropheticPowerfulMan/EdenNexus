try {
  const theme = localStorage.getItem("eden-theme");
  if (theme === "light" || theme === "dark")
    document.documentElement.dataset.theme = theme;
} catch {
  // Follow the system colour scheme when local preferences are unavailable.
}
// Resolve against this script so the same public files work at both deployment paths.
const directory = new URL("./listen/", document.currentScript.src).pathname;
const library = document.querySelector("main");
const message = document.getElementById("status");

function unavailable() {
  message.textContent = "Storage unavailable / Stockage indisponible";
}

function updateCount() {
  message.textContent = library.querySelector("article")
    ? ""
    : "No saved lessons / Aucune leçon enregistrée";
}

function showRecording(db, item) {
  if (
    typeof item.src !== "string" ||
    !item.src.startsWith(directory) ||
    !/^(recall|listening|service)-(en|fr)\.wav$/.test(
      item.src.slice(directory.length),
    ) ||
    !(item.audio instanceof Blob) ||
    !item.audio.type.startsWith("audio/") ||
    item.audio.size < 44 ||
    item.audio.size > 3000000
  )
    return;

  const article = document.createElement("article");
  const title = document.createElement("h2");
  const play = document.createElement("audio");
  const text = document.createElement("p");
  const remove = document.createElement("button");
  title.textContent = item.title;
  play.controls = true;
  play.preload = "none";
  play.src = URL.createObjectURL(item.audio);
  play.setAttribute("aria-label", item.title);
  text.textContent = item.transcript;
  remove.textContent = "Remove copy / Supprimer la copie";
  remove.onclick = () => {
    const txn = db.transaction("downloads", "readwrite");
    txn.objectStore("downloads").delete(item.src);
    txn.onabort = unavailable;
    txn.oncomplete = () => {
      play.pause();
      URL.revokeObjectURL(play.src);
      article.remove();
      updateCount();
      (library.querySelector("button") || library.querySelector("a")).focus();
    };
  };
  article.append(title, play, text, remove);
  library.append(article);
}

try {
  const request = indexedDB.open("eden-public-audio", 1);
  request.onerror = unavailable;
  request.onupgradeneeded = () =>
    request.result.createObjectStore("downloads", { keyPath: "src" });
  request.onsuccess = () => {
    const db = request.result;
    const saved = db
      .transaction("downloads")
      .objectStore("downloads")
      .getAll(IDBKeyRange.bound(directory, directory + "\uffff"));
    saved.onerror = unavailable;
    saved.onsuccess = () => {
      saved.result.forEach((item) => showRecording(db, item));
      updateCount();
    };
  };
} catch {
  unavailable();
}
