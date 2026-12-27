(() => {
  const root = document.documentElement;
  const key = 'eden-theme';
  function load() {
    try { root.dataset.theme = localStorage.getItem(key) === 'light' ? 'light' : 'dark'; }
    catch { root.dataset.theme ||= 'dark'; }
  }
  load();
  window.addEventListener('pageshow', load);
  window.addEventListener('storage', e => { if (e.key === key) load(); });
  document.addEventListener('click', e => {
    if (!e.target.closest('[data-uf-theme]')) return;
    root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem(key, root.dataset.theme); } catch {}
  });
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
})();
