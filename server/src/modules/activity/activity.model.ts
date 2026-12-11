import { Schema, Types, model, type InferSchemaType } from 'mongoose';

export const ACTIVITY_ACTIONS = [
  'service.created',
  'service.updated',
  'service.deleted',
  'incident.created',
  'incident.status_changed',
  'incident.escalated',
  'simulation.applied',
] as const;
export const ENTITY_TYPES = ['service', 'incident', 'simulation'] as const;

export type ActivityAction = (typeof ACTIVITY_ACTIONS)[number];
export type EntityType = (typeof ENTITY_TYPES)[number];

/** Append-only audit trail of important changes. */
const activitySchema = new Schema(
  {
    action: { type: String, enum: ACTIVITY_ACTIONS, required: true },
    entityType: { type: String, enum: ENTITY_TYPES, required: true },
    entityId: { type: Types.ObjectId, required: true },
    entityLabel: { type: String, required: true }, // kept so the entry still reads well after the entity is deleted
    message: { type: String, required: true, maxlength: 500 },
    actor: {
      id: { type: Types.ObjectId, ref: 'User', default: null },
      name: { type: String, required: true },
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

// Activity feed: newest first (with _id as tie-breaker), optionally filtered by entity type.
activitySchema.index({ createdAt: -1, _id: -1 });
activitySchema.index({ entityType: 1, createdAt: -1 });

export type Activity = InferSchemaType<typeof activitySchema>;
export const ActivityModel = model('Activity', activitySchema);
