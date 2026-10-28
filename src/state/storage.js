const STORAGE_KEY = 'ken-lao-pickleball-tournament';

// Storage can be unavailable (private browsing, blocked site data), so the app
// falls back to a fresh event instead of failing.
export function loadState(fallback) {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    // Merging keeps events saved by older versions working when fields are added.
    return saved ? { ...fallback, ...JSON.parse(saved) } : fallback;
  } catch {
    return fallback;
  }
}

export function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore: the event keeps running, it just won't survive a refresh.
  }
}
