import type { MetricKey } from '../services/service.model.js';

export const METRIC_LABELS: Record<MetricKey, string> = {
  cpu: 'CPU utilization',
  memory: 'Memory utilization',
  responseTimeMs: 'Response time',
  availability: 'Availability',
};

export function formatMetricValue(metric: MetricKey, value: number): string {
  if (metric === 'responseTimeMs') return `${Math.round(value)} ms`;
  if (metric === 'availability') return value > 0 ? 'up' : 'down';
  return `${Math.round(value)}%`;
}
