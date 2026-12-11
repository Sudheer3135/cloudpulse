import type { Types } from 'mongoose';
import { ActivityModel, type ActivityAction, type EntityType } from './activity.model.js';
import type { Actor } from '../../utils/actor.js';

interface ActivityInput {
  action: ActivityAction;
  entityType: EntityType;
  entityId: Types.ObjectId | string;
  entityLabel: string;
  message: string;
  actor: Actor;
}

/**
 * Record an audit entry. Activity logging must never break the user's actual operation,
 * so failures are logged and swallowed.
 */
export async function logActivity(input: ActivityInput): Promise<void> {
  try {
    await ActivityModel.create(input);
  } catch (err) {
    console.error('[activity] failed to record activity', err);
  }
}
