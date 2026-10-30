// Dark is the default; the sun/moon toggle switches to light. The choice is
// remembered on this device only (storage is a convenience: if it's blocked,
// the app is simply dark each visit).
export const THEME_KEY = 'skibidinks-theme';
export const THEMES = ['dark', 'light'];

/** The theme showing now (index.html applies the saved one before the first paint). */
export function readTheme() {
  if (document.documentElement.dataset.theme === 'light') return 'light';
  try {
    return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Ignore: see above.
  }
}
