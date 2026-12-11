import { Schema, Types, model, type InferSchemaType, type HydratedDocument } from 'mongoose';

export const ENVIRONMENTS = ['production', 'staging', 'development'] as const;
export const HEALTH_STATUSES = ['healthy', 'warning', 'critical', 'unknown'] as const;
export const METRIC_KEYS = ['cpu', 'memory', 'responseTimeMs', 'availability'] as const;

export type HealthStatus = (typeof HEALTH_STATUSES)[number];
export type MetricKey = (typeof METRIC_KEYS)[number];

/** A warning and a critical level for one metric. Critical must be higher than warning. */
const thresholdPairSchema = new Schema(
  {
    warning: { type: Number, required: true, min: 0 },
    critical: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const thresholdsSchema = new Schema(
  {
    cpu: { type: thresholdPairSchema, required: true, default: () => ({ warning: 70, critical: 90 }) },
    memory: { type: thresholdPairSchema, required: true, default: () => ({ warning: 75, critical: 90 }) },
    responseTimeMs: { type: thresholdPairSchema, required: true, default: () => ({ warning: 500, critical: 1500 }) },
  },
  { _id: false },
);

/** The most recent sample, copied onto the service so list pages need no extra query. */
const latestMetricsSchema = new Schema(
  {
    cpu: { type: Number, required: true },
    memory: { type: Number, required: true },
    responseTimeMs: { type: Number, required: true },
    available: { type: Boolean, required: true },
    recordedAt: { type: Date, required: true },
  },
  { _id: false },
);

/** Why the service is not healthy, e.g. "cpu 93 >= critical 90". Rebuilt on every evaluation. */
const breachSchema = new Schema(
  {
    metric: { type: String, enum: METRIC_KEYS, required: true },
    level: { type: String, enum: ['warning', 'critical'], required: true },
    value: { type: Number, required: true },
    threshold: { type: Number, required: true },
  },
  { _id: false },
);

/** Baseline values the simulator generates samples around (simulated data only). */
const simulationProfileSchema = new Schema(
  {
    enabled: { type: Boolean, default: true },
    cpu: { type: Number, default: 35, min: 0, max: 100 },
    memory: { type: Number, default: 45, min: 0, max: 100 },
    responseTimeMs: { type: Number, default: 180, min: 1, max: 60000 },
    available: { type: Boolean, default: true },
  },
  { _id: false },
);

const serviceSchema = new Schema(
  {
    // Service identifiers look like "payments-api". unique creates the index used for lookups and duplicate checks.
    name: { type: String, required: true, unique: true, trim: true, lowercase: true, maxlength: 50 },
    description: { type: String, trim: true, maxlength: 500, default: '' },
    environment: { type: String, enum: ENVIRONMENTS, required: true, default: 'production' },
    team: { type: String, required: true, trim: true, maxlength: 60 },
    url: { type: String, trim: true, maxlength: 300, default: '' },
    status: { type: String, enum: HEALTH_STATUSES, required: true, default: 'unknown' },
    thresholds: { type: thresholdsSchema, required: true, default: () => ({}) },
    latestMetrics: { type: latestMetricsSchema, default: null },
    breaches: { type: [breachSchema], default: [] },
    simulation: { type: simulationProfileSchema, required: true, default: () => ({}) },
    createdBy: { type: Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

// Note: `value` is a Mongoose subdocument, so Object.values(value) would return Mongoose internals,
// not the three pairs. List the metric keys explicitly instead.
const THRESHOLD_KEYS = ['cpu', 'memory', 'responseTimeMs'] as const;
serviceSchema.path('thresholds').validate(function validateThresholds(value: Thresholds) {
  return THRESHOLD_KEYS.every((key) => value[key].critical > value[key].warning);
}, 'Each critical threshold must be greater than its warning threshold');

export type Service = InferSchemaType<typeof serviceSchema>;
export type ServiceDocument = HydratedDocument<Service>;
export type Thresholds = { cpu: ThresholdPair; memory: ThresholdPair; responseTimeMs: ThresholdPair };
export type ThresholdPair = { warning: number; critical: number };

export const ServiceModel = model('Service', serviceSchema);
