(() => {
  const form = document.getElementById("uf-photo-form");
  const input = form.elements.photo;
  const remove = form.elements.remove;
  const status = document.getElementById("uf-photo-status");
  const fr = document.documentElement.lang.startsWith("fr");
  let pending = false;
  form.addEventListener("submit", event => { event.preventDefault(); save(false); });
  remove.addEventListener("click", () => {
    if (confirm(fr ? "Supprimer cette photo de votre compte ?" : "Remove this photo from your account?")) save(true);
  });
  async function save(deleting) {
    if (pending) return;
    if (!deleting && input.files[0]?.size > 4194304) {
      status.textContent = fr ? "La photo dépasse 4 Mio." : "The photo exceeds 4 MiB.";
      return;
    }
    const data = new FormData(form);
    if (deleting) {
      data.delete("photo");
      data.set("remove", "1");
    }
    pending = true;
    status.textContent = fr ? "Enregistrement…" : "Saving…";
    form.querySelectorAll("button,input[type=file]").forEach(control => {control.disabled = true;});
    try {
      const response = await fetch(form.action, {
        method:"POST", body:data, credentials:"same-origin", mode:"same-origin", redirect:"error",
        headers:{"X-CSRFToken": form.elements.csrfmiddlewaretoken.value},
      });
      if (response.status !== 204) throw new Error("Photo update failed");
      document.querySelectorAll(".profile-portrait, .uf-profile b").forEach(slot => {
        slot.querySelector("img")?.remove();
        if (deleting) return;
        const image = new Image();
        image.alt = "";
        image.src = form.action;
        image.addEventListener("error", () => image.remove());
        slot.append(image);
      });
      remove.hidden = deleting;
      form.reset();
      status.textContent = deleting ? (fr ? "Photo supprimée." : "Photo removed.") : (fr ? "Photo enregistrée." : "Photo saved.");
    } catch {
      status.textContent = fr ? "Impossible d’enregistrer. Vérifiez la photo et votre connexion." : "Could not save. Check your photo and connection.";
    } finally {
      pending = false;
      form.querySelectorAll("button,input[type=file]").forEach(control => {control.disabled = false;});
    }
  }
})();
