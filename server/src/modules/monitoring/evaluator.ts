import type { HealthStatus, MetricKey, Thresholds } from '../services/service.model.js';

export interface MetricSample {
  cpu: number;
  memory: number;
  responseTimeMs: number;
  available: boolean;
}

export type BreachLevel = 'warning' | 'critical';

export interface Breach {
  metric: MetricKey;
  level: BreachLevel;
  value: number;
  threshold: number;
}

export interface Evaluation {
  status: Exclude<HealthStatus, 'unknown'>;
  breaches: Breach[];
}

const THRESHOLD_METRICS = ['cpu', 'memory', 'responseTimeMs'] as const;

/**
 * Pure function: compare one sample with a service's thresholds.
 *
 * Rules
 * - A value at or above the critical threshold is a critical breach.
 * - Otherwise, a value at or above the warning threshold is a warning breach.
 * - An unavailable service is always critical. Its other readings are not meaningful
 *   while it is down, so only the availability breach is reported.
 * - Service status is the worst level found (critical > warning > healthy).
 */
export function evaluateSample(sample: MetricSample, thresholds: Thresholds): Evaluation {
  if (!sample.available) {
    return {
      status: 'critical',
      breaches: [{ metric: 'availability', level: 'critical', value: 0, threshold: 1 }],
    };
  }

  const breaches: Breach[] = [];
  for (const metric of THRESHOLD_METRICS) {
    const value = sample[metric];
    const { warning, critical } = thresholds[metric];
    if (value >= critical) breaches.push({ metric, level: 'critical', value, threshold: critical });
    else if (value >= warning) breaches.push({ metric, level: 'warning', value, threshold: warning });
  }

  const status = breaches.some((b) => b.level === 'critical')
    ? 'critical'
    : breaches.length > 0
      ? 'warning'
      : 'healthy';

  return { status, breaches };
}
