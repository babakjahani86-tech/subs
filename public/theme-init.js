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
      storedPalette === 'velvet-magenta' ||
      storedPalette === 'custom'
        ? storedPalette
        : 'rose-berry';

    var root = document.documentElement;
    root.dataset.theme = resolved;
    root.dataset.themePref = pref;
    root.dataset.pinkPalette = palette;
    root.classList.toggle('dark', resolved === 'dark');
    root.style.colorScheme = resolved;

    if (palette === 'custom') {
      var customHex = localStorage.getItem('kinetic_studio_custom_ui_accent_hex');
      if (customHex && /^#[0-9a-fA-F]{6}$/.test(customHex)) {
        var r = parseInt(customHex.slice(1, 3), 16);
        var g = parseInt(customHex.slice(3, 5), 16);
        var b = parseInt(customHex.slice(5, 7), 16);
        root.style.setProperty('--accent-primary', customHex);
        root.style.setProperty('--accent-soft', 'rgba(' + r + ',' + g + ',' + b + ',' + (resolved === 'dark' ? '0.16' : '0.11') + ')');
        root.style.setProperty('--accent-border', 'rgba(' + r + ',' + g + ',' + b + ',' + (resolved === 'dark' ? '0.36' : '0.28') + ')');
      }
    }
  } catch (_e) {
    document.documentElement.dataset.theme = 'light';
    document.documentElement.dataset.pinkPalette = 'rose-berry';
  }
})();
