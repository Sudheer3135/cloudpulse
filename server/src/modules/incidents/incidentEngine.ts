import type { Types } from 'mongoose';
import { IncidentModel, formatIncidentNumber, type IncidentDocument, type IncidentSeverity } from './incident.model.js';
import { nextSequence } from './counter.model.js';
import { isMoreSevere } from './transitions.js';
import { METRIC_KEYS, type MetricKey } from '../services/service.model.js';
import type { Breach, Evaluation } from '../monitoring/evaluator.js';
import { METRIC_LABELS, formatMetricValue } from '../monitoring/metricLabels.js';
import { logActivity } from '../activity/activity.js';
import { SYSTEM_ACTOR } from '../../utils/actor.js';

/** What happened to incidents during one evaluation; returned to the UI so it can show feedback. */
export interface IncidentOutcome {
  action: 'created' | 'escalated' | 'updated' | 'recovered' | 'breach_returned';
  incidentId: string;
  number: string;
  metric: MetricKey;
}

interface ServiceRef {
  _id: Types.ObjectId;
  name: string;
}

const DUPLICATE_KEY = 11000;

export function severityForBreach(breach: Breach): IncidentSeverity {
  return breach.level === 'critical' ? 'critical' : 'medium';
}

function incidentTitle(serviceName: string, breach: Breach): string {
  if (breach.metric === 'availability') return `${serviceName} is unavailable`;
  return `${METRIC_LABELS[breach.metric]} above ${breach.level} threshold on ${serviceName}`;
}

function describeBreach(breach: Breach): string {
  if (breach.metric === 'availability') return 'Service did not respond to the availability check';
  return `${METRIC_LABELS[breach.metric]} reached ${formatMetricValue(breach.metric, breach.value)} (${breach.level} threshold ${formatMetricValue(breach.metric, breach.threshold)})`;
}

/**
 * Keep incidents in step with the latest evaluation of a service. For every metric:
 *
 * 1. Breached and no active incident      -> open a new automated incident.
 * 2. Breached and an active incident      -> fold it into that incident (no duplicate);
 *                                            escalate severity if the breach got worse.
 * 3. Not breached and an active incident  -> note on the timeline that the metric recovered.
 *                                            The incident stays open: a human must resolve it.
 *
 * All updates are single atomic MongoDB operations with a condition in the filter, so two
 * evaluations running at the same time cannot both escalate or both create an incident.
 * Every update also requires the incident to still hold its dedupeKey: if a user resolved it after
 * the snapshot below was read, the update matches nothing and the resolved incident is left alone.
 */
export async function reconcileIncidents(service: ServiceRef, evaluation: Evaluation, now = new Date()): Promise<IncidentOutcome[]> {
  const active = await IncidentModel.find({ service: service._id, dedupeKey: { $exists: true } });
  const activeByMetric = new Map(active.map((incident) => [incident.dedupeKey as MetricKey, incident]));
  const outcomes: IncidentOutcome[] = [];

  for (const metric of METRIC_KEYS) {
    const breach = evaluation.breaches.find((b) => b.metric === metric);
    const incident = activeByMetric.get(metric);

    if (breach && !incident) {
      outcomes.push(await openIncident(service, breach, now));
    } else if (breach && incident) {
      outcomes.push(...(await foldBreachIntoIncident(service, incident, breach, now)));
    } else if (!breach && incident && !incident.trigger?.recovered) {
      const recovered = await markRecovered(incident, now);
      if (recovered) outcomes.push(recovered);
    }
  }
  return outcomes;
}

async function openIncident(service: ServiceRef, breach: Breach, now: Date): Promise<IncidentOutcome> {
  const number = await nextSequence('incident');
  const severity = severityForBreach(breach);
  const title = incidentTitle(service.name, breach);
  try {
    const incident = await IncidentModel.create({
      number,
      title,
      description: `Automated incident. ${describeBreach(breach)}. Detected by CloudPulse simulated monitoring.`,
      service: service._id,
      serviceName: service.name,
      severity,
      status: 'open',
      source: 'automated',
      dedupeKey: breach.metric,
      trigger: { ...breach, lastValue: breach.value, lastSeenAt: now, breachCount: 1, recovered: false },
      timeline: [{ type: 'created', message: `Incident opened automatically: ${describeBreach(breach)}`, actor: SYSTEM_ACTOR, at: now }],
      createdBy: SYSTEM_ACTOR,
    });
    await logActivity({
      action: 'incident.created',
      entityType: 'incident',
      entityId: incident._id,
      entityLabel: formatIncidentNumber(number),
      message: `${formatIncidentNumber(number)} opened (${severity}): ${title}`,
      actor: SYSTEM_ACTOR,
    });
    return { action: 'created', incidentId: incident.id, number: formatIncidentNumber(number), metric: breach.metric };
  } catch (err) {
    // Another evaluation created the same incident a moment earlier; the unique index stopped
    // the duplicate. Treat this sample as a repeat breach of that incident instead.
    if ((err as { code?: number }).code !== DUPLICATE_KEY) throw err;
    const existing = await IncidentModel.findOne({ service: service._id, dedupeKey: breach.metric });
    if (!existing) throw err;
    const [outcome] = await foldBreachIntoIncident(service, existing, breach, now);
    return outcome!;
  }
}

async function foldBreachIntoIncident(
  service: ServiceRef,
  incident: IncidentDocument,
  breach: Breach,
  now: Date,
): Promise<IncidentOutcome[]> {
  const ref = { incidentId: incident.id as string, number: formatIncidentNumber(incident.number), metric: breach.metric };
  const outcomes: IncidentOutcome[] = [];
  // Matches only while the incident is still active (resolving it removes the dedupeKey).
  const stillActive = { _id: incident._id, dedupeKey: breach.metric };

  // Always: remember the latest value and count the repeat (no new timeline entry, to avoid noise).
  const folded = await IncidentModel.updateOne(stillActive, {
    $set: { 'trigger.lastValue': breach.value, 'trigger.lastSeenAt': now },
    $inc: { 'trigger.breachCount': 1 },
  });
  // Resolved since we read it: this breach belongs to a new incident.
  if (folded.matchedCount === 0) return [await openIncident(service, breach, now)];

  // The metric had recovered and is now breaching again.
  const returned = await IncidentModel.updateOne(
    { ...stillActive, 'trigger.recovered': true },
    {
      $set: { 'trigger.recovered': false },
      $push: { timeline: { type: 'breach_returned', message: `Breach returned: ${describeBreach(breach)}`, actor: SYSTEM_ACTOR, at: now } },
    },
  );
  if (returned.modifiedCount === 1) outcomes.push({ action: 'breach_returned', ...ref });

  // Escalate when the breach is now more severe than the incident (e.g. warning -> critical).
  const newSeverity = severityForBreach(breach);
  if (isMoreSevere(newSeverity, incident.severity)) {
    const title = incidentTitle(incident.serviceName, breach);
    const escalated = await IncidentModel.updateOne(
      { ...stillActive, severity: incident.severity },
      {
        $set: { severity: newSeverity, title, 'trigger.level': breach.level, 'trigger.threshold': breach.threshold },
        $push: {
          timeline: {
            type: 'escalated',
            message: `Severity escalated from ${incident.severity} to ${newSeverity}: ${describeBreach(breach)}`,
            actor: SYSTEM_ACTOR,
            at: now,
          },
        },
      },
    );
    if (escalated.modifiedCount === 1) {
      outcomes.push({ action: 'escalated', ...ref });
      await logActivity({
        action: 'incident.escalated',
        entityType: 'incident',
        entityId: incident._id,
        entityLabel: ref.number,
        message: `${ref.number} escalated from ${incident.severity} to ${newSeverity}`,
        actor: SYSTEM_ACTOR,
      });
    }
  }

  if (outcomes.length === 0) outcomes.push({ action: 'updated', ...ref });
  return outcomes;
}

async function markRecovered(incident: IncidentDocument, now: Date): Promise<IncidentOutcome | null> {
  const metric = incident.dedupeKey as MetricKey;
  const message =
    metric === 'availability'
      ? 'Service is available again. Resolve the incident once the cause is understood.'
      : `${METRIC_LABELS[metric]} is back below its warning threshold. Resolve the incident once the cause is understood.`;

  const result = await IncidentModel.updateOne(
    { _id: incident._id, dedupeKey: metric, 'trigger.recovered': false },
    { $set: { 'trigger.recovered': true }, $push: { timeline: { type: 'metric_recovered', message, actor: SYSTEM_ACTOR, at: now } } },
  );
  if (result.modifiedCount === 0) return null;
  return { action: 'recovered', incidentId: incident.id, number: formatIncidentNumber(incident.number), metric };
}
