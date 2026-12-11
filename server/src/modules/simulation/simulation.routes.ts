import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { ServiceModel } from '../services/service.model.js';
import { recordSample } from '../monitoring/ingest.js';
import { getSimulatorStatus, startSimulator, stopSimulator } from './simulator.js';
import { METRIC_LABELS } from '../monitoring/metricLabels.js';
import { logActivity } from '../activity/activity.js';
import { actorFrom, requireRole } from '../../middleware/auth.js';
import { idParams, validate } from '../../utils/validate.js';
import { AppError } from '../../utils/AppError.js';

const profileSchema = z.object({
  cpu: z.number().min(0).max(100),
  memory: z.number().min(0).max(100),
  responseTimeMs: z.number().min(1).max(60_000),
  available: z.boolean(),
  enabled: z.boolean().default(true),
});

const simulatorStateSchema = z.object({ running: z.boolean() });

async function getSimulation(_req: Request, res: Response) {
  const services = await ServiceModel.find()
    .sort({ name: 1 })
    .select('name environment status breaches latestMetrics thresholds simulation')
    .lean();
  res.json({ data: { simulator: getSimulatorStatus(), services } });
}

/**
 * Set a service's simulated baseline and record one sample with exactly these values right away,
 * so the effect (status change, incident) is visible immediately instead of on the next tick.
 */
async function applyProfile(req: Request, res: Response) {
  const { id } = validate(idParams, req.params);
  const profile = validate(profileSchema, req.body);
  const actor = actorFrom(req.user);
  const service = await ServiceModel.findById(id);
  if (!service) throw AppError.notFound('Service');

  service.simulation = profile;
  await service.save();
  const { evaluation, incidents } = await recordSample(service, profile, 'manual');

  const summary = profile.available
    ? `CPU ${profile.cpu}%, memory ${profile.memory}%, response ${profile.responseTimeMs} ms`
    : 'service unavailable';
  await logActivity({
    action: 'simulation.applied',
    entityType: 'simulation',
    entityId: service._id,
    entityLabel: service.name,
    message: `Simulated ${summary} on ${service.name} -> ${evaluation.status}${
      evaluation.breaches.length ? ` (${evaluation.breaches.map((b) => METRIC_LABELS[b.metric]).join(', ')})` : ''
    }`,
    actor,
  });

  const fresh = await ServiceModel.findById(id).select('name environment status breaches latestMetrics thresholds simulation').lean();
  res.json({ data: { service: fresh, evaluation, incidents } });
}

/** Pause or resume the background simulator (admins only, affects everyone). */
function setSimulatorState(intervalMs: number) {
  return (req: Request, res: Response) => {
    const { running } = validate(simulatorStateSchema, req.body);
    if (running) startSimulator(intervalMs);
    else stopSimulator();
    res.json({ data: getSimulatorStatus() });
  };
}

export function createSimulationRoutes(intervalMs: number) {
  const router = Router();
  router.get('/', getSimulation);
  router.put('/services/:id', applyProfile);
  router.patch('/simulator', requireRole('admin'), setSimulatorState(intervalMs));
  return router;
}
