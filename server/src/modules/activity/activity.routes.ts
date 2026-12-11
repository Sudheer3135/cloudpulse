import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { ActivityModel, ENTITY_TYPES } from './activity.model.js';
import { validate } from '../../utils/validate.js';

const listActivityQuery = z.object({
  entityType: z.enum(ENTITY_TYPES).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

async function listActivity(req: Request, res: Response) {
  const query = validate(listActivityQuery, req.query);
  const filter = query.entityType ? { entityType: query.entityType } : {};
  const items = await ActivityModel.find(filter).sort({ createdAt: -1, _id: -1 }).limit(query.limit).lean();
  res.json({ data: items });
}

/** Mounted behind requireAuth. Read-only: entries are written by the modules that make changes. */
export const activityRoutes = Router();
activityRoutes.get('/', listActivity);
