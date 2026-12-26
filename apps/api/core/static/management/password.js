(() => {
  const fr = document.documentElement.lang.startsWith("fr");
  let index = 0;
  function attach(root) {
    for (const input of root.querySelectorAll('input[type="password"]')) {
      if (input.closest(".empty-form") || input.dataset.visibilityControl) continue;
      input.dataset.visibilityControl = "true";
      input.id ||= "uf-secret-" + (++index);
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "button";
      toggle.setAttribute("aria-controls", input.id);
      const render = () => {
        toggle.textContent = input.type === "password"
          ? (fr ? "Afficher" : "Show") : (fr ? "Masquer" : "Hide");
      };
      toggle.addEventListener("click", () => {
        input.type = input.type === "password" ? "text" : "password";
        render();
      });
      render();
      const label = input.closest("label");
      if (label) label.htmlFor = input.id;
      (label || input).after(toggle);
    }
  }
  attach(document);
  document.addEventListener("formset:added", event => attach(event.target));
})();
