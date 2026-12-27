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