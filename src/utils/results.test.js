import { describe, it, expect } from 'vitest';
import { isValidResult } from './results';

describe('isValidResult', () => {
  it('accepts a decided game', () => {
    expect(isValidResult(11, 7)).toBe(true);
  });

  it('rejects ties, negatives and non-numbers', () => {
    expect(isValidResult(9, 9)).toBe(false);
    expect(isValidResult(-1, 11)).toBe(false);
    expect(isValidResult(NaN, 11)).toBe(false);
    expect(isValidResult(10.5, 11)).toBe(false);
  });
});
