import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { ActivityModel, ENTITY_TYPES } from './activity.model.js';
import { AppError } from '../../utils/AppError.js';
import { objectId, validate } from '../../utils/validate.js';

const listActivityQuery = z.object({
  entityType: z.enum(ENTITY_TYPES).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  before: objectId.optional(), // cursor: the last id of the previous page
});

async function listActivity(req: Request, res: Response) {
  const query = validate(listActivityQuery, req.query);
  const filter: Record<string, unknown> = query.entityType ? { entityType: query.entityType } : {};

  if (query.before) {
    const cursor = await ActivityModel.findById(query.before).select('createdAt').lean();
    if (!cursor) throw new AppError(400, 'INVALID_CURSOR', 'Unknown activity cursor');
    // Same order as the sort below, so entries sharing a timestamp are neither skipped nor repeated.
    filter.$or = [{ createdAt: { $lt: cursor.createdAt } }, { createdAt: cursor.createdAt, _id: { $lt: cursor._id } }];
  }

  // One extra row tells us whether there is another page without a count query.
  const rows = await ActivityModel.find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .limit(query.limit + 1)
    .lean();
  const items = rows.slice(0, query.limit);
  const nextCursor = rows.length > query.limit ? String(items[items.length - 1]!._id) : null;
  res.json({ data: items, meta: { nextCursor } });
}

/** Mounted behind requireAuth. Read-only: entries are written by the modules that make changes. */
export const activityRoutes = Router();
activityRoutes.get('/', listActivity);
