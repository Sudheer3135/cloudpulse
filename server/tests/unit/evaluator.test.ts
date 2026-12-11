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
