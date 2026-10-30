import { describe, it, expect } from 'vitest';
import { formatFee, parseFee } from './eventInfo';

describe('parseFee', () => {
  it('reads pesos, blank as free', () => {
    expect(parseFee('')).toBe(0);
    expect(parseFee(undefined)).toBe(0);
    expect(parseFee('200')).toBe(200);
    expect(parseFee('₱1,500.50')).toBe(1500.5);
    expect(parseFee(350)).toBe(350);
  });

  it('turns away amounts it cannot use', () => {
    for (const bad of ['-5', 'abc', '1.234', '100001']) expect(parseFee(bad)).toBeNaN();
  });
});

describe('formatFee', () => {
  it('shows pesos, or Free', () => {
    expect(formatFee(0)).toBe('Free');
    expect(formatFee(200)).toBe('₱200');
    expect(formatFee(1500.5)).toBe('₱1,500.50');
  });
});
