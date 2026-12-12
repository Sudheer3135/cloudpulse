import { MetricModel, type METRIC_SOURCES } from './metric.model.js';
import { evaluateSample, type Evaluation, type MetricSample } from './evaluator.js';
import { ServiceModel, type ServiceDocument } from '../services/service.model.js';
import { reconcileIncidents, type IncidentOutcome } from '../incidents/incidentEngine.js';

export interface IngestResult {
  evaluation: Evaluation;
  incidents: IncidentOutcome[];
}

const round = (n: number, digits = 1) => Math.round(n * 10 ** digits) / 10 ** digits;

/**
 * The monitoring pipeline for one sample:
 *   1. evaluate it against the service's thresholds
 *   2. update the service's current status, breaches and latest values
 *      (if the service was deleted meanwhile, stop here: nothing is stored, no incidents)
 *   3. store it in the metrics collection (history for charts)
 *   4. open / update / note recovery on incidents
 */
export async function recordSample(
  service: ServiceDocument,
  raw: MetricSample,
  source: (typeof METRIC_SOURCES)[number],
  now = new Date(),
): Promise<IngestResult> {
  const sample: MetricSample = {
    cpu: round(raw.cpu),
    memory: round(raw.memory),
    responseTimeMs: Math.round(raw.responseTimeMs),
    available: raw.available,
  };
  const evaluation = evaluateSample(sample, service.thresholds);

  const updated = await ServiceModel.updateOne(
    { _id: service._id },
    { $set: { status: evaluation.status, breaches: evaluation.breaches, latestMetrics: { ...sample, recordedAt: now } } },
  );
  if (updated.matchedCount === 0) return { evaluation, incidents: [] };

  await MetricModel.create({ service: service._id, ...sample, status: evaluation.status, source, recordedAt: now });
  const incidents = await reconcileIncidents(service, evaluation, now);
  return { evaluation, incidents };
}

/**
 * Re-run the evaluation on the latest stored values without recording a new sample.
 * Used when thresholds change, so health and incidents reflect the new limits immediately.
 */
export async function reevaluateService(service: ServiceDocument): Promise<IngestResult | null> {
  if (!service.latestMetrics) return null;
  const evaluation = evaluateSample(service.latestMetrics, service.thresholds);
  await ServiceModel.updateOne({ _id: service._id }, { $set: { status: evaluation.status, breaches: evaluation.breaches } });
  const incidents = await reconcileIncidents(service, evaluation);
  return { evaluation, incidents };
}
