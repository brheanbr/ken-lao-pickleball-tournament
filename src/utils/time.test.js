import { describe, it, expect } from 'vitest';
import { formatDuration } from './time';

describe('formatDuration', () => {
  it('formats durations under an hour as m:ss', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(59_999)).toBe('0:59');
    expect(formatDuration(12 * 60_000 + 5_000)).toBe('12:05');
  });

  it('adds hours from an hour up', () => {
    expect(formatDuration(3_600_000 + 2 * 60_000 + 3_000)).toBe('1:02:03');
  });

  it('never shows a negative duration', () => {
    expect(formatDuration(-5_000)).toBe('0:00');
  });
});
