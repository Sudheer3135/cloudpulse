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

function thrownBy(fn: () => void): AppError {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(AppError);
    return err as AppError;
  }
  return expect.unreachable('expected an AppError to be thrown');
}

describe('incident state machine edge cases', () => {
  it.each([
    ['open', 'open', false],
    ['open', 'acknowledged', true],
    ['open', 'investigating', true],
    ['open', 'resolved', false],
    ['acknowledged', 'open', false],
    ['acknowledged', 'acknowledged', false],
    ['acknowledged', 'investigating', true],
    ['acknowledged', 'resolved', true],
    ['investigating', 'open', false],
    ['investigating', 'acknowledged', false],
    ['investigating', 'investigating', false],
    ['investigating', 'resolved', true],
    ['resolved', 'open', false],
    ['resolved', 'acknowledged', false],
    ['resolved', 'investigating', false],
    ['resolved', 'resolved', false],
  ] as const)('canTransition(%s, %s) is %s', (from, to, expected) => {
    expect(canTransition(from, to)).toBe(expected);
  });

  it.each([
    ['open', 'resolved'],
    ['acknowledged', 'open'],
    ['investigating', 'open'],
    ['investigating', 'acknowledged'],
    ['resolved', 'open'],
    ['resolved', 'acknowledged'],
    ['resolved', 'investigating'],
  ] as const)('rejects %s -> %s with a 409 INVALID_STATUS_TRANSITION even with a note', (from, to) => {
    const err = thrownBy(() => assertTransition(from, to, 'Restarted the pod'));
    expect(err.statusCode).toBe(409);
    expect(err.code).toBe('INVALID_STATUS_TRANSITION');
    expect(err.message).toContain(`Cannot move incident from ${from} to ${to}`);
  });

  it.each(['open', 'acknowledged', 'investigating', 'resolved'] as const)('rejects %s -> itself with a 409', (status) => {
    const err = thrownBy(() => assertTransition(status, status));
    expect(err.statusCode).toBe(409);
    expect(err.code).toBe('INVALID_STATUS_TRANSITION');
    expect(err.message).toMatch(new RegExp(`already ${status}`));
  });

  it('says a resolved incident is final and lists no allowed statuses', () => {
    const err = thrownBy(() => assertTransition('resolved', 'open', 'note'));
    expect(err.message).toContain('Resolved incidents cannot be changed');
    expect(err.details).toEqual({ from: 'resolved', to: 'open', allowed: [] });
  });

  it('includes from, to and the allowed statuses in the error details', () => {
    const err = thrownBy(() => assertTransition('open', 'resolved', 'note'));
    expect(err.details).toEqual({ from: 'open', to: 'resolved', allowed: ['acknowledged', 'investigating'] });
  });

  it.each([
    ['acknowledged', undefined],
    ['acknowledged', ''],
    ['acknowledged', '   '],
    ['acknowledged', '\t\n '],
    ['investigating', undefined],
    ['investigating', ''],
    ['investigating', '\t\n '],
  ] as const)('rejects %s -> resolved with note %j as a 400', (from, note) => {
    const err = thrownBy(() => assertTransition(from, 'resolved', note));
    expect(err.statusCode).toBe(400);
    expect(err.code).toBe('BAD_REQUEST');
    expect(err.message).toMatch(/resolution note is required/);
  });

  it.each([
    ['open', 'resolved'],
    ['resolved', 'resolved'],
  ] as const)('reports the 409 transition error before the missing note for %s -> %s', (from, to) => {
    const err = thrownBy(() => assertTransition(from, to));
    expect(err.statusCode).toBe(409);
    expect(err.code).toBe('INVALID_STATUS_TRANSITION');
  });

  it.each([
    ['medium', 'low'],
    ['high', 'medium'],
    ['critical', 'high'],
  ] as const)('ranks %s above %s, and not the other way round', (higher, lower) => {
    expect(isMoreSevere(higher, lower)).toBe(true);
    expect(isMoreSevere(lower, higher)).toBe(false);
  });
});
