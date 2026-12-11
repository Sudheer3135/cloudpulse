import type { Request, Response } from 'express';
import { ServiceModel } from './service.model.js';
import { createServiceSchema, listServicesQuery, metricRangeQuery, updateServiceSchema } from './service.schemas.js';
import { IncidentModel } from '../incidents/incident.model.js';
import { MetricModel } from '../monitoring/metric.model.js';
import { getMetricSeries } from '../monitoring/metricSeries.js';
import { recordSample, reevaluateService } from '../monitoring/ingest.js';
import { generateSample } from '../simulation/simulator.js';
import { logActivity } from '../activity/activity.js';
import { actorFrom } from '../../middleware/auth.js';
import { idParams, validate } from '../../utils/validate.js';
import { escapeRegex } from '../../utils/escapeRegex.js';
import { AppError } from '../../utils/AppError.js';

const ACTIVE = { status: { $ne: 'resolved' } } as const;

async function findServiceOr404(id: string) {
  const service = await ServiceModel.findById(id);
  if (!service) throw AppError.notFound('Service');
  return service;
}

async function assertNameAvailable(name: string, exceptId?: string) {
  const clash = await ServiceModel.exists({ name, ...(exceptId && { _id: { $ne: exceptId } }) });
  if (clash) throw AppError.conflict(`A service named "${name}" already exists`);
}

export async function listServices(req: Request, res: Response) {
  const query = validate(listServicesQuery, req.query);
  const filter: Record<string, unknown> = {};
  if (query.status) filter.status = query.status;
  if (query.environment) filter.environment = query.environment;
  if (query.search) {
    const pattern = new RegExp(escapeRegex(query.search), 'i');
    filter.$or = [{ name: pattern }, { team: pattern }];
  }

  const [services, activeCounts] = await Promise.all([
    ServiceModel.find(filter).sort({ name: 1 }).lean(),
    IncidentModel.aggregate<{ _id: string; count: number }>([
      { $match: ACTIVE },
      { $group: { _id: '$service', count: { $sum: 1 } } },
    ]),
  ]);
  const countByService = new Map(activeCounts.map((c) => [String(c._id), c.count]));

  res.json({
    data: services.map((s) => ({ ...s, activeIncidentCount: countByService.get(String(s._id)) ?? 0 })),
  });
}

export async function getService(req: Request, res: Response) {
  const { id } = validate(idParams, req.params);
  const service = await findServiceOr404(id);
  const activeIncidents = await IncidentModel.find({ service: service._id, ...ACTIVE })
    .sort({ createdAt: -1 })
    .select('number title severity status source createdAt')
    .lean();
  res.json({ data: { ...service.toObject(), activeIncidents } });
}

export async function createService(req: Request, res: Response) {
  const input = validate(createServiceSchema, req.body);
  const actor = actorFrom(req.user);
  await assertNameAvailable(input.name);

  const service = await ServiceModel.create({ ...input, createdBy: actor.id });
  // Take a first simulated reading straight away so the new service shows a real status, not "unknown".
  await recordSample(service, generateSample(service.simulation), 'simulator');

  await logActivity({
    action: 'service.created',
    entityType: 'service',
    entityId: service._id,
    entityLabel: service.name,
    message: `Registered service ${service.name} (${service.environment}, team ${service.team})`,
    actor,
  });
  const fresh = await ServiceModel.findById(service._id).lean();
  res.status(201).json({ data: fresh });
}

export async function updateService(req: Request, res: Response) {
  const { id } = validate(idParams, req.params);
  const input = validate(updateServiceSchema, req.body);
  const actor = actorFrom(req.user);
  const service = await findServiceOr404(id);
  if (input.name && input.name !== service.name) await assertNameAvailable(input.name, id);

  const changed = (Object.keys(input) as (keyof typeof input)[]).filter(
    (key) => JSON.stringify(input[key]) !== JSON.stringify(service.toObject()[key]),
  );
  if (changed.length === 0) {
    res.json({ data: service.toObject(), meta: { changed: [] } });
    return;
  }

  service.set(input);
  await service.save();

  // New thresholds may change the service's health right now (and open or note incidents).
  const reevaluation = changed.includes('thresholds') ? await reevaluateService(service) : null;

  await logActivity({
    action: 'service.updated',
    entityType: 'service',
    entityId: service._id,
    entityLabel: service.name,
    message: `Updated ${changed.join(', ')} of ${service.name}`,
    actor,
  });
  const fresh = await ServiceModel.findById(service._id).lean();
  res.json({ data: fresh, meta: { changed, incidents: reevaluation?.incidents ?? [] } });
}

export async function deleteService(req: Request, res: Response) {
  const { id } = validate(idParams, req.params);
  const actor = actorFrom(req.user);
  const service = await findServiceOr404(id);

  const activeIncidents = await IncidentModel.countDocuments({ service: service._id, ...ACTIVE });
  if (activeIncidents > 0) {
    throw AppError.conflict(
      `${service.name} has ${activeIncidents} active incident${activeIncidents > 1 ? 's' : ''}. Resolve ${activeIncidents > 1 ? 'them' : 'it'} before deleting the service.`,
    );
  }

  // Metric samples are only meaningful with their service; resolved incidents are kept as history.
  await MetricModel.deleteMany({ service: service._id });
  await service.deleteOne();

  await logActivity({
    action: 'service.deleted',
    entityType: 'service',
    entityId: service._id,
    entityLabel: service.name,
    message: `Deleted service ${service.name}`,
    actor,
  });
  res.status(204).end();
}

export async function getServiceMetrics(req: Request, res: Response) {
  const { id } = validate(idParams, req.params);
  const { range } = validate(metricRangeQuery, req.query);
  const service = await findServiceOr404(id);
  res.json({ data: await getMetricSeries(range, service._id), meta: { range } });
}
