(() => {
  const key = 'icpc-live-board.theme';
  const root = document.documentElement;
  const query = new URLSearchParams(location.search);
  const clean = query.get('clean') === '1';
  const themeParam = query.get('theme');
  const fixedTheme = clean && (themeParam === 'dark' || themeParam === 'light') ? themeParam : null;
  if (location.pathname === '/screen/resolve') root.dataset.view = 'resolve';
  if (clean) root.dataset.clean = 'true';
  let toggle;

  function apply(theme) {
    const next = fixedTheme ?? (theme === 'dark' ? 'dark' : 'light');
    const changed = root.dataset.theme !== next;
    root.dataset.theme = next;
    toggle?.setAttribute('aria-checked', String(next === 'dark'));
    if (changed) window.dispatchEvent(new Event('icpc-theme-change'));
  }

  try {
    apply(localStorage.getItem(key));
  } catch {
    apply('light');
  }

  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) apply(event.newValue);
  });

  window.addEventListener('icpc-projection-theme', event => {
    if (event.detail.initial && !clean && event.detail.theme === 'light') {
      try {
        if (localStorage.getItem(key) === 'dark') return;
      } catch {}
    }
    apply(event.detail.theme);
  });

  document.addEventListener('DOMContentLoaded', () => {
    toggle = document.querySelector('[data-theme-toggle]');
    if (!toggle) return;
    apply(root.dataset.theme);
    toggle.addEventListener('click', () => {
      const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
      apply(next);
      try {
        localStorage.setItem(key, next);
      } catch {
        // The current page can still switch if browser storage is unavailable.
      }
    });
  });
})();
