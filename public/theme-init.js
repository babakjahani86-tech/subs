(function () {
  try {
    var stored = localStorage.getItem('kinetic_studio_theme');
    var pref = stored === 'light' || stored === 'dark' || stored === 'system' ? stored : 'light';
    var prefersDark =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches;
    var resolved = pref === 'system' ? (prefersDark ? 'dark' : 'light') : pref;

    var storedPalette = localStorage.getItem('kinetic_studio_pink_palette');
    var palette =
      storedPalette === 'rose-berry' ||
      storedPalette === 'sakura' ||
      storedPalette === 'velvet-magenta'
        ? storedPalette
        : 'rose-berry';

    var root = document.documentElement;
    root.dataset.theme = resolved;
    root.dataset.themePref = pref;
    root.dataset.pinkPalette = palette;
    root.classList.toggle('dark', resolved === 'dark');
    root.style.colorScheme = resolved;
  } catch (_e) {
    document.documentElement.dataset.theme = 'light';
    document.documentElement.dataset.pinkPalette = 'rose-berry';
  }
})();
