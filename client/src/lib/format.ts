import type { IncidentSeverity, IncidentStatus, MetricKey } from './types';

export const METRIC_LABELS: Record<MetricKey, string> = {
  cpu: 'CPU',
  memory: 'Memory',
  responseTimeMs: 'Response time',
  availability: 'Availability',
};

export function formatMetric(metric: MetricKey, value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  if (metric === 'responseTimeMs') return `${Math.round(value).toLocaleString()} ms`;
  if (metric === 'availability') return value > 0 ? 'Up' : 'Down';
  return `${Math.round(value)}%`;
}

export const incidentNumber = (n: number) => `INC-${n}`;

export const STATUS_LABELS: Record<IncidentStatus, string> = {
  open: 'Open',
  acknowledged: 'Acknowledged',
  investigating: 'Investigating',
  resolved: 'Resolved',
};

export const SEVERITY_LABELS: Record<IncidentSeverity, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  critical: 'Critical',
};

const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

export function timeAgo(iso: string | Date, now = Date.now()): string {
  const seconds = Math.round((new Date(iso).getTime() - now) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 45) return 'just now';
  if (abs < 3600) return relative.format(Math.round(seconds / 60), 'minute');
  if (abs < 86400) return relative.format(Math.round(seconds / 3600), 'hour');
  return relative.format(Math.round(seconds / 86400), 'day');
}

export function formatDuration(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / 60000));
  if (minutes < 1) return '<1m';
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ${minutes % 60}m`;
  return `${Math.floor(hours / 24)}d ${hours % 24}h`;
}

const dateTime = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
export const formatDateTime = (iso: string) => dateTime.format(new Date(iso));

const clock = new Intl.DateTimeFormat('en', { hour: '2-digit', minute: '2-digit' });
export const formatClock = (iso: string | number) => clock.format(new Date(iso));
