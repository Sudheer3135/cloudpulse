import { describe, expect, it } from 'vitest';
import { generateSample } from '../../src/modules/simulation/simulator.js';

describe('generateSample', () => {
  const profile = { cpu: 50, memory: 60, responseTimeMs: 200, available: true };

  it('returns the baseline when the random source is centred', () => {
    expect(generateSample(profile, () => 0.5)).toEqual(profile);
  });

  it('stays within a small band around the baseline', () => {
    const low = generateSample(profile, () => 0);
    const high = generateSample(profile, () => 0.9999);
    expect(low.cpu).toBeCloseTo(47);
    expect(high.cpu).toBeLessThanOrEqual(53);
    expect(low.responseTimeMs).toBeCloseTo(180);
  });

  it('clamps percentages to 0-100 and latency to at least 1 ms', () => {
    const sample = generateSample({ cpu: 99, memory: 0.5, responseTimeMs: 1, available: true }, () => 0.9999);
    expect(sample.cpu).toBeLessThanOrEqual(100);
    const lowSample = generateSample({ cpu: 1, memory: 0.5, responseTimeMs: 1, available: true }, () => 0);
    expect(lowSample.cpu).toBeGreaterThanOrEqual(0);
    expect(lowSample.memory).toBeGreaterThanOrEqual(0);
    expect(lowSample.responseTimeMs).toBeGreaterThanOrEqual(1);
  });

  it('keeps availability exactly as configured', () => {
    expect(generateSample({ ...profile, available: false }).available).toBe(false);
  });
});
