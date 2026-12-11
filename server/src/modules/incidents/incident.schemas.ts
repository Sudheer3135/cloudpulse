import { z } from 'zod';
import { INCIDENT_SEVERITIES, INCIDENT_STATUSES } from './incident.model.js';
import { objectId } from '../../utils/validate.js';

export const createIncidentSchema = z.object({
  title: z.string().trim().min(5, 'Title must be at least 5 characters').max(140, 'Title must be at most 140 characters'),
  description: z.string().trim().max(2000, 'Description must be at most 2000 characters').default(''),
  serviceId: objectId,
  severity: z.enum(INCIDENT_SEVERITIES),
});

export const changeStatusSchema = z.object({
  status: z.enum(INCIDENT_STATUSES),
  note: z.string().trim().max(2000, 'Note must be at most 2000 characters').optional(),
});

export const addNoteSchema = z.object({
  message: z.string().trim().min(2, 'Note must be at least 2 characters').max(1000, 'Note must be at most 1000 characters'),
});

export const listIncidentsQuery = z.object({
  // "active" is a shortcut for every status except resolved.
  status: z.enum([...INCIDENT_STATUSES, 'active']).optional(),
  severity: z.enum(INCIDENT_SEVERITIES).optional(),
  serviceId: objectId.optional(),
  search: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
