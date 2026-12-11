import type { Request, Response } from 'express';
import { IncidentModel, formatIncidentNumber } from './incident.model.js';
import { nextSequence } from './counter.model.js';
import { changeIncidentStatus } from './incidentWorkflow.js';
import { addNoteSchema, changeStatusSchema, createIncidentSchema, listIncidentsQuery } from './incident.schemas.js';
import { ServiceModel } from '../services/service.model.js';
import { logActivity } from '../activity/activity.js';
import { actorFrom } from '../../middleware/auth.js';
import { idParams, validate } from '../../utils/validate.js';
import { escapeRegex } from '../../utils/escapeRegex.js';
import { AppError } from '../../utils/AppError.js';

const LIST_FIELDS = 'number title serviceName service severity status source createdAt updatedAt resolvedAt acknowledgedAt';

export async function listIncidents(req: Request, res: Response) {
  const query = validate(listIncidentsQuery, req.query);
  const filter: Record<string, unknown> = {};
  if (query.status === 'active') filter.status = { $ne: 'resolved' };
  else if (query.status) filter.status = query.status;
  if (query.severity) filter.severity = query.severity;
  if (query.serviceId) filter.service = query.serviceId;
  if (query.search) {
    const numberMatch = /^(?:inc-)?(\d+)$/i.exec(query.search);
    const pattern = new RegExp(escapeRegex(query.search), 'i');
    filter.$or = [{ title: pattern }, { serviceName: pattern }, ...(numberMatch ? [{ number: Number(numberMatch[1]) }] : [])];
  }

  const [items, total] = await Promise.all([
    IncidentModel.find(filter)
      .sort({ createdAt: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .select(LIST_FIELDS)
      .lean(),
    IncidentModel.countDocuments(filter),
  ]);

  res.json({
    data: items,
    meta: { page: query.page, limit: query.limit, total, totalPages: Math.max(1, Math.ceil(total / query.limit)) },
  });
}

export async function getIncident(req: Request, res: Response) {
  const { id } = validate(idParams, req.params);
  const incident = await IncidentModel.findById(id).lean();
  if (!incident) throw AppError.notFound('Incident');
  // The service may have been deleted since; the incident keeps serviceName for that case.
  const service = await ServiceModel.findById(incident.service).select('name status environment team latestMetrics thresholds').lean();
  res.json({ data: { ...incident, serviceDetails: service } });
}

export async function createIncident(req: Request, res: Response) {
  const input = validate(createIncidentSchema, req.body);
  const actor = actorFrom(req.user);
  const service = await ServiceModel.findById(input.serviceId).select('name').lean();
  if (!service) throw AppError.badRequest('The selected service does not exist');

  const number = await nextSequence('incident');
  const incident = await IncidentModel.create({
    number,
    title: input.title,
    description: input.description,
    service: service._id,
    serviceName: service.name,
    severity: input.severity,
    source: 'manual',
    timeline: [{ type: 'created', message: `Incident reported manually by ${actor.name}`, actor }],
    createdBy: actor,
  });

  const label = formatIncidentNumber(number);
  await logActivity({
    action: 'incident.created',
    entityType: 'incident',
    entityId: incident._id,
    entityLabel: label,
    message: `${label} reported (${input.severity}): ${input.title}`,
    actor,
  });
  res.status(201).json({ data: incident.toObject() });
}

export async function updateIncidentStatus(req: Request, res: Response) {
  const { id } = validate(idParams, req.params);
  const input = validate(changeStatusSchema, req.body);
  const incident = await changeIncidentStatus(id, input.status, actorFrom(req.user), input.note);
  res.json({ data: incident.toObject() });
}

export async function addIncidentNote(req: Request, res: Response) {
  const { id } = validate(idParams, req.params);
  const { message } = validate(addNoteSchema, req.body);
  const actor = actorFrom(req.user);
  const incident = await IncidentModel.findOneAndUpdate(
    { _id: id },
    { $push: { timeline: { type: 'note', message, actor, at: new Date() } } },
    { returnDocument: 'after' },
  ).lean();
  if (!incident) throw AppError.notFound('Incident');
  res.status(201).json({ data: incident });
}
