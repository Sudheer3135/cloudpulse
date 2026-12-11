import { Schema, Types, model, type InferSchemaType } from 'mongoose';
import { HEALTH_STATUSES } from '../services/service.model.js';

export const METRIC_SOURCES = ['simulator', 'manual', 'seed'] as const;
const RETENTION_DAYS = 7;

/**
 * One monitoring sample for one service. This is an append-only, unbounded series, so it lives in
 * its own collection instead of an array inside the service document.
 */
const metricSchema = new Schema({
  service: { type: Types.ObjectId, ref: 'Service', required: true },
  cpu: { type: Number, required: true, min: 0, max: 100 },
  memory: { type: Number, required: true, min: 0, max: 100 },
  responseTimeMs: { type: Number, required: true, min: 0 },
  available: { type: Boolean, required: true },
  status: { type: String, enum: HEALTH_STATUSES, required: true },
  source: { type: String, enum: METRIC_SOURCES, required: true },
  recordedAt: { type: Date, required: true, default: () => new Date() },
});

// Service detail page: "samples for service X in the last N hours, newest first".
metricSchema.index({ service: 1, recordedAt: -1 });
// Dashboard trends query all services by time range. The TTL option also deletes samples
// older than the retention window automatically, so simulated data cannot grow forever.
metricSchema.index({ recordedAt: 1 }, { expireAfterSeconds: RETENTION_DAYS * 24 * 60 * 60 });

export type Metric = InferSchemaType<typeof metricSchema>;
export const MetricModel = model('Metric', metricSchema);
