import { describe, expect, it } from 'vitest';
import { evaluateSample } from '../../src/modules/monitoring/evaluator.js';

const thresholds = {
  cpu: { warning: 70, critical: 90 },
  memory: { warning: 75, critical: 90 },
  responseTimeMs: { warning: 500, critical: 1500 },
};
const normal = { cpu: 30, memory: 40, responseTimeMs: 200, available: true };

describe('evaluateSample', () => {
  it('is healthy when every metric is below its warning threshold', () => {
    expect(evaluateSample(normal, thresholds)).toEqual({ status: 'healthy', breaches: [] });
  });

  it('reports a warning breach at exactly the warning threshold', () => {
    const result = evaluateSample({ ...normal, cpu: 70 }, thresholds);
    expect(result.status).toBe('warning');
    expect(result.breaches).toEqual([{ metric: 'cpu', level: 'warning', value: 70, threshold: 70 }]);
  });

  it('reports a critical breach at or above the critical threshold', () => {
    const result = evaluateSample({ ...normal, cpu: 90 }, thresholds);
    expect(result.status).toBe('critical');
    expect(result.breaches).toEqual([{ metric: 'cpu', level: 'critical', value: 90, threshold: 90 }]);
  });

  it('uses the worst level across metrics and lists every breach', () => {
    const result = evaluateSample({ ...normal, memory: 80, responseTimeMs: 2000 }, thresholds);
    expect(result.status).toBe('critical');
    expect(result.breaches.map((b) => [b.metric, b.level])).toEqual([
      ['memory', 'warning'],
      ['responseTimeMs', 'critical'],
    ]);
  });

  it('treats an unavailable service as critical and reports only availability', () => {
    const result = evaluateSample({ ...normal, cpu: 99, available: false }, thresholds);
    expect(result).toEqual({
      status: 'critical',
      breaches: [{ metric: 'availability', level: 'critical', value: 0, threshold: 1 }],
    });
  });

  it('just below the warning threshold is still healthy', () => {
    expect(evaluateSample({ ...normal, cpu: 69.9 }, thresholds).status).toBe('healthy');
  });
});

describe('evaluateSample edge cases', () => {
  it.each([
    ['memory', 90],
    ['responseTimeMs', 1500],
  ] as const)('reports a critical breach at exactly the %s critical threshold (%s)', (metric, value) => {
    expect(evaluateSample({ ...normal, [metric]: value }, thresholds)).toEqual({
      status: 'critical',
      breaches: [{ metric, level: 'critical', value, threshold: value }],
    });
  });

  it.each([
    ['memory', 75],
    ['responseTimeMs', 500],
  ] as const)('reports a warning breach at exactly the %s warning threshold (%s)', (metric, value) => {
    expect(evaluateSample({ ...normal, [metric]: value }, thresholds)).toEqual({
      status: 'warning',
      breaches: [{ metric, level: 'warning', value, threshold: value }],
    });
  });

  it.each([
    ['memory', 89.9, 75],
    ['responseTimeMs', 1499, 500],
  ] as const)('just below the %s critical threshold (%s) is a warning against the warning threshold', (metric, value, threshold) => {
    expect(evaluateSample({ ...normal, [metric]: value }, thresholds)).toEqual({
      status: 'warning',
      breaches: [{ metric, level: 'warning', value, threshold }],
    });
  });

  it.each([
    ['cpu', 250, 90],
    ['memory', 100, 90],
    ['responseTimeMs', 30000, 1500],
  ] as const)('far above the %s critical threshold (%s) reports one critical breach with the actual value', (metric, value, threshold) => {
    expect(evaluateSample({ ...normal, [metric]: value }, thresholds)).toEqual({
      status: 'critical',
      breaches: [{ metric, level: 'critical', value, threshold }],
    });
  });

  it('treats an unavailable service as critical even when every reading is normal', () => {
    expect(evaluateSample({ ...normal, available: false }, thresholds)).toEqual({
      status: 'critical',
      breaches: [{ metric: 'availability', level: 'critical', value: 0, threshold: 1 }],
    });
  });

  it('lists breaches in the order cpu, memory, responseTimeMs', () => {
    expect(evaluateSample({ ...normal, cpu: 95, memory: 95, responseTimeMs: 2000 }, thresholds)).toEqual({
      status: 'critical',
      breaches: [
        { metric: 'cpu', level: 'critical', value: 95, threshold: 90 },
        { metric: 'memory', level: 'critical', value: 95, threshold: 90 },
        { metric: 'responseTimeMs', level: 'critical', value: 2000, threshold: 1500 },
      ],
    });
  });

  it('uses the thresholds it is given, not built-in defaults', () => {
    const custom = {
      cpu: { warning: 10, critical: 20 },
      memory: { warning: 50, critical: 60 },
      responseTimeMs: { warning: 100, critical: 200 },
    };
    expect(evaluateSample({ cpu: 15, memory: 60, responseTimeMs: 99, available: true }, custom)).toEqual({
      status: 'critical',
      breaches: [
        { metric: 'cpu', level: 'warning', value: 15, threshold: 10 },
        { metric: 'memory', level: 'critical', value: 60, threshold: 60 },
      ],
    });
  });
});
