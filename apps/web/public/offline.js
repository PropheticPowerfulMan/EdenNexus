const request = indexedDB.open("eden-public-audio", 1);
request.onupgradeneeded = () =>
  request.result.createObjectStore("downloads", { keyPath: "src" });
request.onsuccess = () => {
  const db = request.result;
  const saved = db.transaction("downloads").objectStore("downloads").getAll();
  saved.onsuccess = () => {
    for (const item of saved.result) {
      if (
        !/^\/listen\/(recall|listening|service)-(en|fr)\.wav$/.test(item.src) ||
        !(item.audio instanceof Blob)
      )
        continue;
      const article = document.createElement("article"),
        title = document.createElement("h2"),
        play = document.createElement("audio"),
        text = document.createElement("p"),
        remove = document.createElement("button");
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
        txn.oncomplete = () => {
          play.pause();
          URL.revokeObjectURL(play.src);
          article.remove();
        };
      };
      article.append(title, play, text, remove);
      document.querySelector("main").appendChild(article);
    }
  };
};
