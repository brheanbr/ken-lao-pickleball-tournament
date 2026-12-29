import { describe, it, expect } from 'vitest';
import { accentTokens, CLUB, clubTitle } from './club';

describe('club settings', () => {
  it('are SKIBIDINKS when nothing else is set', () => {
    expect(CLUB).toEqual({ name: 'SKIBIDINKS', sport: 'Pickleball', logo: '/skibidinks-logo.jpg', accent: null });
    expect(clubTitle).toBe('SKIBIDINKS Pickleball');
  });

  it('work out readable accent tokens from one colour', () => {
    // Text on a dark blue reads best in white; on a light yellow, in dark.
    expect(accentTokens('#1d4ed8').dark['--on-accent']).toBe('#ffffff');
    expect(accentTokens('#fde047').dark['--on-accent']).toBe('#0a0f1c');
    const { dark, light } = accentTokens('#2563eb');
    expect(dark['--accent']).toBe('#2563eb');
    expect(dark['--accent-text']).toBe('#2563eb');
    // Darkened for text on the light theme's white.
    expect(light['--accent-text']).toMatch(/color-mix\(in srgb, #2563eb \d+%, black\)/);
    expect(light['--accent-soft']).toMatch(/#2563eb/);
  });
});
