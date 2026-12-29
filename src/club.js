/**
 * The club this site is for. Each site sets these when it's built (see
 * `.env`, and the README's "Another club"); with nothing set it's SKIBIDINKS.
 */
const env = import.meta.env;
const setting = (value, fallback) => (typeof value === 'string' && value.trim() ? value.trim() : fallback);

export const CLUB = {
  name: setting(env.VITE_CLUB_NAME, 'SKIBIDINKS'),
  // The word after the name, in the accent colour: "SKIBIDINKS Pickleball".
  sport: setting(env.VITE_CLUB_SPORT, 'Pickleball'),
  logo: setting(env.VITE_CLUB_LOGO, '/skibidinks-logo.jpg'),
  // Optional: the club's own accent colour, as #rrggbb. Unset keeps the lime.
  accent: /^#[0-9a-f]{6}$/i.test(setting(env.VITE_CLUB_ACCENT, '')) ? env.VITE_CLUB_ACCENT.trim() : null,
};

/** "SKIBIDINKS Pickleball". */
export const clubTitle = `${CLUB.name} ${CLUB.sport}`;

// WCAG relative luminance of a #rrggbb colour.
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/**
 * The theme's accent tokens worked out from one colour, for dark and light:
 * text on the accent is dark or white, whichever reads better; accent text
 * on the light theme's white is darkened so it stays readable.
 */
export function accentTokens(accent) {
  const lum = luminance(accent);
  const onAccent = contrast(lum, luminance('#0a0f1c')) >= contrast(lum, 1) ? '#0a0f1c' : '#ffffff';
  const shared = {
    '--accent': accent,
    '--accent-hover': `color-mix(in srgb, ${accent} 85%, white)`,
    '--on-accent': onAccent,
  };
  return {
    dark: { ...shared, '--accent-text': accent, '--accent-soft': `color-mix(in srgb, ${accent} 14%, transparent)` },
    light: {
      ...shared,
      '--accent-text': `color-mix(in srgb, ${accent} 62%, black)`,
      '--accent-soft': `color-mix(in srgb, ${accent} 16%, transparent)`,
    },
  };
}

/** Puts the club's accent colour (if it has one) into the page's theme. */
export function applyClubAccent(doc = document) {
  if (!CLUB.accent) return;
  const { dark, light } = accentTokens(CLUB.accent);
  const rules = (tokens) => Object.entries(tokens).map(([k, v]) => `${k}: ${v};`).join(' ');
  const style = doc.createElement('style');
  style.dataset.club = 'accent';
  style.textContent = `:root { ${rules(dark)} } :root[data-theme='light'] { ${rules(light)} }`;
  doc.head.appendChild(style);
}
