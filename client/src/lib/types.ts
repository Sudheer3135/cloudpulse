/** Shapes returned by the CloudPulse API (mirrors the server's Mongoose models). */

export type Role = 'admin' | 'engineer';
export type HealthStatus = 'healthy' | 'warning' | 'critical' | 'unknown';
export type Environment = 'production' | 'staging' | 'development';
export type MetricKey = 'cpu' | 'memory' | 'responseTimeMs' | 'availability';
export type IncidentStatus = 'open' | 'acknowledged' | 'investigating' | 'resolved';
export type IncidentSeverity = 'low' | 'medium' | 'high' | 'critical';
export type MetricRange = '1h' | '6h' | '24h';

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
}

export interface ThresholdPair {
  warning: number;
  critical: number;
}

export interface Thresholds {
  cpu: ThresholdPair;
  memory: ThresholdPair;
  responseTimeMs: ThresholdPair;
}

export interface LatestMetrics {
  cpu: number;
  memory: number;
  responseTimeMs: number;
  available: boolean;
  recordedAt: string;
}

export interface Breach {
  metric: MetricKey;
  level: 'warning' | 'critical';
  value: number;
  threshold: number;
}

export interface SimulationProfile {
  enabled: boolean;
  cpu: number;
  memory: number;
  responseTimeMs: number;
  available: boolean;
}

export interface Service {
  _id: string;
  name: string;
  description: string;
  environment: Environment;
  team: string;
  url: string;
  status: HealthStatus;
  thresholds: Thresholds;
  latestMetrics: LatestMetrics | null;
  breaches: Breach[];
  simulation: SimulationProfile;
  createdAt: string;
  updatedAt: string;
  activeIncidentCount?: number;
}

export interface IncidentSummary {
  _id: string;
  number: number;
  title: string;
  service: string;
  serviceName: string;
  severity: IncidentSeverity;
  status: IncidentStatus;
  source: 'automated' | 'manual';
  createdAt: string;
  updatedAt?: string;
  acknowledgedAt?: string | null;
  resolvedAt?: string | null;
}

export interface ServiceDetail extends Service {
  activeIncidents: IncidentSummary[];
}

export interface Actor {
  id: string | null;
  name: string;
}

export type TimelineType = 'created' | 'status_changed' | 'escalated' | 'metric_recovered' | 'breach_returned' | 'note';

export interface TimelineEntry {
  _id: string;
  type: TimelineType;
  message: string;
  from?: IncidentStatus;
  to?: IncidentStatus;
  actor: Actor;
  at: string;
}

export interface IncidentTrigger {
  metric: MetricKey;
  level: 'warning' | 'critical';
  value: number;
  threshold: number;
  lastValue: number;
  lastSeenAt: string;
  breachCount: number;
  recovered: boolean;
}

export interface Incident extends IncidentSummary {
  description: string;
  trigger: IncidentTrigger | null;
  timeline: TimelineEntry[];
  acknowledgedBy: Actor | null;
  resolvedBy: Actor | null;
  resolutionNote: string;
  createdBy: Actor;
  serviceDetails?: Pick<Service, '_id' | 'name' | 'status' | 'environment' | 'team' | 'latestMetrics' | 'thresholds'> | null;
}

export interface MetricPoint {
  t: string;
  avgCpu: number | null;
  maxCpu: number | null;
  avgMemory: number | null;
  maxMemory: number | null;
  avgResponseTimeMs: number | null;
  maxResponseTimeMs: number | null;
  availabilityPct: number;
  samples: number;
}

export type ActivityAction =
  | 'service.created'
  | 'service.updated'
  | 'service.deleted'
  | 'incident.created'
  | 'incident.status_changed'
  | 'incident.escalated'
  | 'simulation.applied';

export interface Activity {
  _id: string;
  action: ActivityAction;
  entityType: 'service' | 'incident' | 'simulation';
  entityId: string;
  entityLabel: string;
  message: string;
  actor: Actor;
  createdAt: string;
}

export interface DashboardSummary {
  services: Record<HealthStatus, number> & { total: number };
  incidents: Record<IncidentStatus, number> & {
    active: number;
    activeBySeverity: Record<IncidentSeverity, number>;
    mttrMinutes: number | null;
    resolvedInWindow: number;
    mttrWindowDays: number;
  };
  recentIncidents: IncidentSummary[];
  recentActivity: Activity[];
}

export interface IncidentOutcome {
  action: 'created' | 'escalated' | 'updated' | 'recovered' | 'breach_returned';
  incidentId: string;
  number: string;
  metric: MetricKey;
}

export interface Paginated<T> {
  data: T[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

export interface CursorPage<T> {
  data: T[];
  meta: { nextCursor: string | null };
}
