import { describe, expect, it } from 'vitest';
import { assertTransition, canTransition, isMoreSevere } from '../../src/modules/incidents/transitions.js';
import { AppError } from '../../src/utils/AppError.js';

describe('incident state machine', () => {
  it.each([
    ['open', 'acknowledged'],
    ['open', 'investigating'],
    ['acknowledged', 'investigating'],
    ['acknowledged', 'resolved'],
    ['investigating', 'resolved'],
  ] as const)('allows %s -> %s', (from, to) => {
    expect(canTransition(from, to)).toBe(true);
  });

  it.each([
    ['open', 'resolved'],
    ['investigating', 'acknowledged'],
    ['investigating', 'open'],
    ['resolved', 'open'],
    ['resolved', 'investigating'],
  ] as const)('rejects %s -> %s', (from, to) => {
    expect(canTransition(from, to)).toBe(false);
    expect(() => assertTransition(from, to, 'note')).toThrowError(AppError);
  });

  it('rejects a transition to the same status', () => {
    expect(() => assertTransition('open', 'open')).toThrowError(/already open/);
  });

  it('requires a resolution note to resolve', () => {
    expect(() => assertTransition('investigating', 'resolved')).toThrowError(/resolution note is required/);
    expect(() => assertTransition('investigating', 'resolved', '   ')).toThrowError(/resolution note is required/);
    expect(() => assertTransition('investigating', 'resolved', 'Restarted the pod')).not.toThrow();
  });

  it('explains which statuses are allowed next', () => {
    try {
      assertTransition('open', 'resolved', 'note');
      expect.unreachable();
    } catch (err) {
      expect((err as AppError).statusCode).toBe(409);
      expect((err as AppError).message).toContain('acknowledged, investigating');
    }
  });

  it('ranks severities', () => {
    expect(isMoreSevere('critical', 'medium')).toBe(true);
    expect(isMoreSevere('medium', 'critical')).toBe(false);
    expect(isMoreSevere('high', 'high')).toBe(false);
  });
});
