import { describe, expect, it } from 'vitest';
import { formatDuration, formatMetric, timeAgo } from './format';
import { ApiError } from './api';

describe('formatMetric', () => {
  it('formats each metric with its unit', () => {
    expect(formatMetric('cpu', 93.6)).toBe('94%');
    expect(formatMetric('responseTimeMs', 1530.4)).toBe('1,530 ms');
    expect(formatMetric('availability', 0)).toBe('Down');
    expect(formatMetric('availability', 1)).toBe('Up');
  });

  it('shows a dash for missing values', () => {
    expect(formatMetric('cpu', null)).toBe('—');
    expect(formatMetric('memory', undefined)).toBe('—');
  });
});

describe('formatDuration', () => {
  it.each([
    [20_000, '<1m'],
    [5 * 60_000, '5m'],
    [95 * 60_000, '1h 35m'],
    [26 * 60 * 60_000, '1d 2h'],
    [-1000, '<1m'],
  ])('%i ms -> %s', (ms, expected) => {
    expect(formatDuration(ms)).toBe(expected);
  });
});

describe('timeAgo', () => {
  const now = new Date('2026-12-11T12:00:00Z').getTime();
  it('uses friendly relative times', () => {
    expect(timeAgo(new Date(now - 10_000), now)).toBe('just now');
    expect(timeAgo(new Date(now - 5 * 60_000), now)).toBe('5 minutes ago');
    expect(timeAgo(new Date(now - 3 * 3600_000), now)).toBe('3 hours ago');
    expect(timeAgo(new Date(now - 2 * 86400_000), now)).toBe('2 days ago');
  });
});

describe('ApiError.fieldErrors', () => {
  it('maps validation details by field path', () => {
    const err = new ApiError(400, 'VALIDATION_ERROR', 'Some fields are invalid', [
      { field: 'name', message: 'Too short' },
      { field: 'thresholds.cpu.critical', message: 'Must be above warning' },
    ]);
    expect(err.fieldErrors).toEqual({ name: 'Too short', 'thresholds.cpu.critical': 'Must be above warning' });
  });

  it('is empty for other errors', () => {
    expect(new ApiError(409, 'CONFLICT', 'Exists').fieldErrors).toEqual({});
  });
});
