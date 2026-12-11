/**
 * Demo data for CloudPulse. ALL DATA IS SYNTHETIC: fictional services, teams and users.
 *
 *   npm run seed
 *
 * Wipes the CloudPulse collections in the configured database and recreates:
 *   - 2 users (admin + engineer)
 *   - 8 services with 24 hours of simulated metric history (one sample every 5 minutes)
 *   - 3 resolved incidents (with realistic timelines, used for MTTR) and 2 active incidents
 *   - matching activity log entries
 *
 * "payments-api" starts healthy on purpose: it is the service used in the demo walkthrough.
 */
import bcrypt from 'bcryptjs';
import mongoose, { Types } from 'mongoose';
import { env } from '../config/env.js';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { UserModel } from '../modules/auth/user.model.js';
import { ServiceModel, type Thresholds } from '../modules/services/service.model.js';
import { MetricModel } from '../modules/monitoring/metric.model.js';
import { IncidentModel } from '../modules/incidents/incident.model.js';
import { CounterModel } from '../modules/incidents/counter.model.js';
import { ActivityModel } from '../modules/activity/activity.model.js';
import { evaluateSample, type MetricSample } from '../modules/monitoring/evaluator.js';
import { SYSTEM_ACTOR, type Actor } from '../utils/actor.js';

export const DEMO_USERS = {
  admin: { name: 'Riya Kapoor', email: 'admin@cloudpulse.test', password: 'Admin@12345', role: 'admin' as const },
  engineer: { name: 'Arjun Mehta', email: 'engineer@cloudpulse.test', password: 'Engineer@12345', role: 'engineer' as const },
};

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const SAMPLE_EVERY = 5 * MINUTE;

const DEFAULT_THRESHOLDS: Thresholds = {
  cpu: { warning: 70, critical: 90 },
  memory: { warning: 75, critical: 90 },
  responseTimeMs: { warning: 500, critical: 1500 },
};

interface SeedService {
  name: string;
  description: string;
  environment: 'production' | 'staging' | 'development';
  team: string;
  url: string;
  thresholds?: Thresholds;
  base: { cpu: number; memory: number; responseTimeMs: number };
}

const SERVICES: SeedService[] = [
  {
    name: 'payments-api',
    description: 'Processes card and UPI payments for checkout.',
    environment: 'production',
    team: 'Payments',
    url: 'https://payments.example.com',
    base: { cpu: 38, memory: 52, responseTimeMs: 160 },
  },
  {
    name: 'checkout-web',
    description: 'Customer-facing checkout web application.',
    environment: 'production',
    team: 'Storefront',
    url: 'https://shop.example.com',
    base: { cpu: 34, memory: 48, responseTimeMs: 210 },
  },
  {
    name: 'auth-service',
    description: 'Login, sessions and token issuing.',
    environment: 'production',
    team: 'Identity',
    url: 'https://auth.example.com',
    base: { cpu: 27, memory: 41, responseTimeMs: 95 },
  },
  {
    name: 'orders-service',
    description: 'Order creation, status and history.',
    environment: 'production',
    team: 'Fulfillment',
    url: 'https://orders.example.com',
    base: { cpu: 44, memory: 58, responseTimeMs: 240 },
  },
  {
    name: 'inventory-db',
    description: 'Primary inventory database cluster.',
    environment: 'production',
    team: 'Data Platform',
    url: '',
    thresholds: {
      cpu: { warning: 70, critical: 90 },
      memory: { warning: 78, critical: 92 },
      responseTimeMs: { warning: 300, critical: 1000 },
    },
    base: { cpu: 41, memory: 66, responseTimeMs: 35 },
  },
  {
    name: 'search-api',
    description: 'Product search and autocomplete.',
    environment: 'production',
    team: 'Discovery',
    url: 'https://search.example.com',
    base: { cpu: 46, memory: 55, responseTimeMs: 280 },
  },
  {
    name: 'reporting-service',
    description: 'Nightly business reports and exports.',
    environment: 'staging',
    team: 'Analytics',
    url: '',
    base: { cpu: 22, memory: 37, responseTimeMs: 420 },
  },
  {
    name: 'notification-worker',
    description: 'Sends email, SMS and push notifications.',
    environment: 'staging',
    team: 'Messaging',
    url: '',
    base: { cpu: 18, memory: 33, responseTimeMs: 130 },
  },
];

/** Deterministic pseudo-random numbers so every seed produces the same demo. */
function createRandom(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}
const random = createRandom(42);
const jitter = (spread: number) => (random() * 2 - 1) * spread;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** A gentle day/night traffic wave, peaking in the afternoon. */
function dailyLoad(at: Date): number {
  const hour = at.getHours() + at.getMinutes() / 60;
  return Math.sin(((hour - 8) / 24) * 2 * Math.PI); // -1..1
}

type Override = (at: Date, sample: MetricSample) => MetricSample;

function buildHistory(now: Date, base: SeedService['base'], overrides: Override[] = []): { at: Date; sample: MetricSample }[] {
  const points: { at: Date; sample: MetricSample }[] = [];
  const start = now.getTime() - 24 * HOUR;
  for (let t = start; t <= now.getTime(); t += SAMPLE_EVERY) {
    const at = new Date(t);
    const load = dailyLoad(at);
    let sample: MetricSample = {
      cpu: clamp(base.cpu + load * 8 + jitter(4), 1, 100),
      memory: clamp(base.memory + load * 3 + jitter(1.5), 1, 100),
      responseTimeMs: Math.max(5, base.responseTimeMs * (1 + load * 0.15 + jitter(0.1))),
      available: true,
    };
    for (const override of overrides) sample = override(at, sample);
    points.push({ at, sample });
  }
  return points;
}

/** Apply a change only between `fromAgo` and `toAgo` (e.g. 9h ago .. 8.4h ago). */
const during =
  (now: Date, fromAgoMs: number, toAgoMs: number, change: (sample: MetricSample, progress: number) => MetricSample): Override =>
  (at, sample) => {
    const from = now.getTime() - fromAgoMs;
    const to = now.getTime() - toAgoMs;
    if (at.getTime() < from || at.getTime() > to) return sample;
    return change(sample, (at.getTime() - from) / Math.max(1, to - from));
  };

const round1 = (n: number) => Math.round(n * 10) / 10;

async function seed() {
  if (env.NODE_ENV === 'production' && !process.argv.includes('--force')) {
    console.error('Refusing to seed in production without --force (this deletes data).');
    process.exit(1);
  }
  await connectDatabase(env.MONGODB_URI);
  console.info(`Seeding database "${mongoose.connection.name}" ...`);

  await Promise.all([
    UserModel.deleteMany({}),
    ServiceModel.deleteMany({}),
    MetricModel.deleteMany({}),
    IncidentModel.deleteMany({}),
    CounterModel.deleteMany({}),
    ActivityModel.deleteMany({}),
  ]);
  await Promise.all([UserModel, ServiceModel, MetricModel, IncidentModel, ActivityModel].map((m) => m.syncIndexes()));

  const now = new Date();
  const ago = (ms: number) => new Date(now.getTime() - ms);

  // Users ------------------------------------------------------------------------------------
  const [admin, engineer] = await Promise.all(
    Object.values(DEMO_USERS).map(async (u) =>
      UserModel.create({ name: u.name, email: u.email, role: u.role, passwordHash: await bcrypt.hash(u.password, 12) }),
    ),
  );
  const adminActor: Actor = { id: admin!.id, name: admin!.name };
  const engineerActor: Actor = { id: engineer!.id, name: engineer!.name };

  // Services + history ------------------------------------------------------------------------
  const overrides: Record<string, Override[]> = {
    // Resolved incident 9h ago: CPU spike on checkout-web during a flash sale.
    'checkout-web': [during(now, 9 * HOUR, 8.4 * HOUR, (s) => ({ ...s, cpu: 93 + jitter(3) }))],
    // Resolved incident 20h ago: auth-service unavailable for ~15 minutes.
    'auth-service': [during(now, 20 * HOUR, 19.75 * HOUR, (s) => ({ ...s, available: false }))],
    // Active incident: inventory-db memory has been creeping up for the last 3 hours.
    'inventory-db': [during(now, 3 * HOUR, 0, (s, p) => ({ ...s, memory: 66 + p * 15 + jitter(0.8) }))],
    // Active incident: search-api latency degraded for the last 50 minutes.
    'search-api': [during(now, 50 * MINUTE, 0, (s, p) => ({ ...s, responseTimeMs: 600 + p * 1250 + jitter(60), cpu: s.cpu + 8 * p }))],
  };

  const serviceIds = new Map<string, Types.ObjectId>();
  for (const def of SERVICES) {
    const thresholds = def.thresholds ?? DEFAULT_THRESHOLDS;
    const history = buildHistory(now, def.base, overrides[def.name]);
    const last = history.at(-1)!;
    const latest = {
      cpu: round1(last.sample.cpu),
      memory: round1(last.sample.memory),
      responseTimeMs: Math.round(last.sample.responseTimeMs),
      available: last.sample.available,
    };
    const evaluation = evaluateSample(latest, thresholds);

    const service = await ServiceModel.create({
      name: def.name,
      description: def.description,
      environment: def.environment,
      team: def.team,
      url: def.url,
      thresholds,
      status: evaluation.status,
      breaches: evaluation.breaches,
      latestMetrics: { ...latest, recordedAt: last.at },
      // The live simulator continues from where the history ends.
      simulation: { enabled: true, ...latest, available: true },
      createdBy: admin!._id,
      createdAt: ago(3 * 24 * HOUR),
    });
    serviceIds.set(def.name, service._id);

    await MetricModel.insertMany(
      history.map(({ at, sample }) => ({
        service: service._id,
        cpu: round1(sample.cpu),
        memory: round1(sample.memory),
        responseTimeMs: Math.round(sample.responseTimeMs),
        available: sample.available,
        status: evaluateSample(sample, thresholds).status,
        source: 'seed',
        recordedAt: at,
      })),
    );
    await ActivityModel.create({
      action: 'service.created',
      entityType: 'service',
      entityId: service._id,
      entityLabel: def.name,
      message: `Registered service ${def.name} (${def.environment}, team ${def.team})`,
      actor: adminActor,
      createdAt: ago(3 * 24 * HOUR - SERVICES.indexOf(def) * MINUTE),
    });
  }

  // Incidents -----------------------------------------------------------------------------------
  let number = 1000;
  const incidents: Parameters<typeof IncidentModel.create>[0][] = [];
  const activities: Record<string, unknown>[] = [];
  const event = (type: string, atMs: number, actor: Actor, message: string, extra: Record<string, string> = {}) => ({
    type,
    message,
    actor,
    at: ago(atMs),
    ...extra,
  });

  // 1. Resolved: checkout-web CPU spike (automated)
  number += 1;
  incidents.push({
    number,
    title: 'CPU utilization above critical threshold on checkout-web',
    description: 'Automated incident. CPU utilization reached 94% (critical threshold 90%). Detected by CloudPulse simulated monitoring.',
    service: serviceIds.get('checkout-web'),
    serviceName: 'checkout-web',
    severity: 'critical',
    status: 'resolved',
    source: 'automated',
    trigger: {
      metric: 'cpu',
      level: 'critical',
      value: 94,
      threshold: 90,
      lastValue: 92.1,
      lastSeenAt: ago(8.4 * HOUR),
      breachCount: 8,
      recovered: true,
    },
    timeline: [
      event('created', 9 * HOUR, SYSTEM_ACTOR, 'Incident opened automatically: CPU utilization reached 94% (critical threshold 90%)'),
      event('status_changed', 9 * HOUR - 4 * MINUTE, engineerActor, 'Status changed from Open to Acknowledged', {
        from: 'open',
        to: 'acknowledged',
      }),
      event(
        'status_changed',
        9 * HOUR - 9 * MINUTE,
        engineerActor,
        'Status changed from Acknowledged to Investigating: Flash sale traffic; checking autoscaling group limits',
        { from: 'acknowledged', to: 'investigating' },
      ),
      event(
        'metric_recovered',
        8.4 * HOUR,
        SYSTEM_ACTOR,
        'CPU utilization is back below its warning threshold. Resolve the incident once the cause is understood.',
      ),
      event(
        'status_changed',
        8.4 * HOUR - 6 * MINUTE,
        engineerActor,
        'Status changed from Investigating to Resolved: Autoscaling max raised from 6 to 10 instances; load spread evenly after scale-out.',
        { from: 'investigating', to: 'resolved' },
      ),
    ],
    acknowledgedBy: engineerActor,
    acknowledgedAt: ago(9 * HOUR - 4 * MINUTE),
    resolvedBy: engineerActor,
    resolvedAt: ago(8.4 * HOUR - 6 * MINUTE),
    resolutionNote: 'Autoscaling max raised from 6 to 10 instances; load spread evenly after scale-out.',
    createdBy: SYSTEM_ACTOR,
    createdAt: ago(9 * HOUR),
  });

  // 2. Resolved: auth-service outage (automated)
  number += 1;
  incidents.push({
    number,
    title: 'auth-service is unavailable',
    description: 'Automated incident. Service did not respond to the availability check. Detected by CloudPulse simulated monitoring.',
    service: serviceIds.get('auth-service'),
    serviceName: 'auth-service',
    severity: 'critical',
    status: 'resolved',
    source: 'automated',
    trigger: {
      metric: 'availability',
      level: 'critical',
      value: 0,
      threshold: 1,
      lastValue: 0,
      lastSeenAt: ago(19.75 * HOUR),
      breachCount: 4,
      recovered: true,
    },
    timeline: [
      event('created', 20 * HOUR, SYSTEM_ACTOR, 'Incident opened automatically: Service did not respond to the availability check'),
      event('status_changed', 20 * HOUR - 2 * MINUTE, adminActor, 'Status changed from Open to Investigating: Paging Identity on-call', {
        from: 'open',
        to: 'investigating',
      }),
      event('note', 20 * HOUR - 8 * MINUTE, adminActor, 'Expired TLS certificate on the internal load balancer; rotating now.'),
      event(
        'metric_recovered',
        19.75 * HOUR,
        SYSTEM_ACTOR,
        'Service is available again. Resolve the incident once the cause is understood.',
      ),
      event(
        'status_changed',
        19.6 * HOUR,
        adminActor,
        'Status changed from Investigating to Resolved: Certificate rotated and auto-renewal alert added.',
        { from: 'investigating', to: 'resolved' },
      ),
    ],
    acknowledgedBy: adminActor,
    acknowledgedAt: ago(20 * HOUR - 2 * MINUTE),
    resolvedBy: adminActor,
    resolvedAt: ago(19.6 * HOUR),
    resolutionNote: 'Certificate rotated and auto-renewal alert added.',
    createdBy: SYSTEM_ACTOR,
    createdAt: ago(20 * HOUR),
  });

  // 3. Resolved: manual incident from support
  number += 1;
  incidents.push({
    number,
    title: 'Customers report failed order confirmation emails',
    description: 'Support received 14 tickets in 30 minutes about missing order confirmation emails.',
    service: serviceIds.get('orders-service'),
    serviceName: 'orders-service',
    severity: 'high',
    status: 'resolved',
    source: 'manual',
    trigger: null,
    timeline: [
      event('created', 14 * HOUR, engineerActor, 'Incident reported manually by Arjun Mehta'),
      event('status_changed', 14 * HOUR - 3 * MINUTE, engineerActor, 'Status changed from Open to Acknowledged', {
        from: 'open',
        to: 'acknowledged',
      }),
      event(
        'status_changed',
        13.5 * HOUR,
        engineerActor,
        'Status changed from Acknowledged to Resolved: Email provider API key had been rotated; updated secret in staging and production.',
        { from: 'acknowledged', to: 'resolved' },
      ),
    ],
    acknowledgedBy: engineerActor,
    acknowledgedAt: ago(14 * HOUR - 3 * MINUTE),
    resolvedBy: engineerActor,
    resolvedAt: ago(13.5 * HOUR),
    resolutionNote: 'Email provider API key had been rotated; updated secret in staging and production.',
    createdBy: engineerActor,
    createdAt: ago(14 * HOUR),
  });

  // 4. Active (acknowledged): inventory-db memory warning
  number += 1;
  incidents.push({
    number,
    title: 'Memory utilization above warning threshold on inventory-db',
    description: 'Automated incident. Memory utilization reached 78% (warning threshold 78%). Detected by CloudPulse simulated monitoring.',
    service: serviceIds.get('inventory-db'),
    serviceName: 'inventory-db',
    severity: 'medium',
    status: 'acknowledged',
    source: 'automated',
    dedupeKey: 'memory',
    trigger: {
      metric: 'memory',
      level: 'warning',
      value: 78.2,
      threshold: 78,
      lastValue: 80.6,
      lastSeenAt: now,
      breachCount: 8,
      recovered: false,
    },
    timeline: [
      event('created', 36 * MINUTE, SYSTEM_ACTOR, 'Incident opened automatically: Memory utilization reached 78% (warning threshold 78%)'),
      event(
        'status_changed',
        30 * MINUTE,
        adminActor,
        'Status changed from Open to Acknowledged: Likely the nightly index rebuild; watching for another hour',
        { from: 'open', to: 'acknowledged' },
      ),
    ],
    acknowledgedBy: adminActor,
    acknowledgedAt: ago(30 * MINUTE),
    createdBy: SYSTEM_ACTOR,
    createdAt: ago(36 * MINUTE),
  });

  // 5. Active (investigating): search-api response time critical
  number += 1;
  incidents.push({
    number,
    title: 'Response time above critical threshold on search-api',
    description:
      'Automated incident. Response time reached 1530 ms (critical threshold 1500 ms). Detected by CloudPulse simulated monitoring.',
    service: serviceIds.get('search-api'),
    serviceName: 'search-api',
    severity: 'critical',
    status: 'investigating',
    source: 'automated',
    dedupeKey: 'responseTimeMs',
    trigger: {
      metric: 'responseTimeMs',
      level: 'critical',
      value: 1530,
      threshold: 1500,
      lastValue: 1840,
      lastSeenAt: now,
      breachCount: 11,
      recovered: false,
    },
    timeline: [
      event('created', 50 * MINUTE, SYSTEM_ACTOR, 'Incident opened automatically: Response time reached 610 ms (warning threshold 500 ms)'),
      event('status_changed', 46 * MINUTE, engineerActor, 'Status changed from Open to Acknowledged', { from: 'open', to: 'acknowledged' }),
      event(
        'escalated',
        14 * MINUTE,
        SYSTEM_ACTOR,
        'Severity escalated from medium to critical: Response time reached 1530 ms (critical threshold 1500 ms)',
      ),
      event(
        'status_changed',
        10 * MINUTE,
        engineerActor,
        'Status changed from Acknowledged to Investigating: Slow queries after the catalogue import; checking index usage',
        { from: 'acknowledged', to: 'investigating' },
      ),
    ],
    acknowledgedBy: engineerActor,
    acknowledgedAt: ago(46 * MINUTE),
    createdBy: SYSTEM_ACTOR,
    createdAt: ago(50 * MINUTE),
  });

  for (const data of incidents) {
    const incident = await IncidentModel.create(data);
    const label = `INC-${incident.number}`;
    for (const entry of incident.timeline) {
      if (entry.type === 'created') {
        activities.push({
          action: 'incident.created',
          entityType: 'incident',
          entityId: incident._id,
          entityLabel: label,
          message: `${label} opened (${incident.severity}): ${incident.title}`,
          actor: entry.actor,
          createdAt: entry.at,
        });
      } else if (entry.type === 'status_changed') {
        activities.push({
          action: 'incident.status_changed',
          entityType: 'incident',
          entityId: incident._id,
          entityLabel: label,
          message:
            entry.to === 'resolved' ? `${label} resolved: ${incident.resolutionNote}` : `${label} moved from ${entry.from} to ${entry.to}`,
          actor: entry.actor,
          createdAt: entry.at,
        });
      } else if (entry.type === 'escalated') {
        activities.push({
          action: 'incident.escalated',
          entityType: 'incident',
          entityId: incident._id,
          entityLabel: label,
          message: `${label} escalated from medium to critical`,
          actor: entry.actor,
          createdAt: entry.at,
        });
      }
    }
  }
  await ActivityModel.insertMany(activities);
  await CounterModel.create({ _id: 'incident', seq: number - 1000 });

  const metricCount = await MetricModel.countDocuments();
  console.info(
    `Seeded ${SERVICES.length} services, ${metricCount} metric samples, ${incidents.length} incidents, ${activities.length + SERVICES.length} activity entries.`,
  );
  console.info('Demo accounts:');
  for (const u of Object.values(DEMO_USERS)) console.info(`  ${u.role.padEnd(8)} ${u.email} / ${u.password}`);
  await disconnectDatabase();
}

seed().catch(async (err) => {
  console.error('Seeding failed:', err);
  await disconnectDatabase();
  process.exit(1);
});
