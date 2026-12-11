import { Schema, Types, model, type InferSchemaType, type HydratedDocument } from 'mongoose';
import { METRIC_KEYS } from '../services/service.model.js';

export const INCIDENT_STATUSES = ['open', 'acknowledged', 'investigating', 'resolved'] as const;
export const INCIDENT_SEVERITIES = ['low', 'medium', 'high', 'critical'] as const;
export const TIMELINE_TYPES = ['created', 'status_changed', 'escalated', 'metric_recovered', 'breach_returned', 'note'] as const;

export type IncidentStatus = (typeof INCIDENT_STATUSES)[number];
export type IncidentSeverity = (typeof INCIDENT_SEVERITIES)[number];
export type TimelineType = (typeof TIMELINE_TYPES)[number];

const actorSchema = new Schema(
  {
    id: { type: Types.ObjectId, ref: 'User', default: null }, // null = the automated monitor
    name: { type: String, required: true },
  },
  { _id: false },
);

const timelineEntrySchema = new Schema(
  {
    type: { type: String, enum: TIMELINE_TYPES, required: true },
    message: { type: String, required: true, maxlength: 1000 },
    from: { type: String, enum: INCIDENT_STATUSES },
    to: { type: String, enum: INCIDENT_STATUSES },
    actor: { type: actorSchema, required: true },
    at: { type: Date, required: true, default: () => new Date() },
  },
  { _id: true },
);

/** Details of the threshold breach that opened an automated incident. */
const triggerSchema = new Schema(
  {
    metric: { type: String, enum: METRIC_KEYS, required: true },
    level: { type: String, enum: ['warning', 'critical'], required: true },
    value: { type: Number, required: true }, // value when the incident was opened
    threshold: { type: Number, required: true },
    lastValue: { type: Number, required: true }, // most recent breaching value
    lastSeenAt: { type: Date, required: true },
    breachCount: { type: Number, required: true, default: 1 }, // repeated breaches folded into this incident
    recovered: { type: Boolean, required: true, default: false },
  },
  { _id: false },
);

const incidentSchema = new Schema(
  {
    number: { type: Number, required: true, unique: true }, // shown as INC-1001
    title: { type: String, required: true, trim: true, maxlength: 140 },
    description: { type: String, trim: true, maxlength: 2000, default: '' },
    service: { type: Types.ObjectId, ref: 'Service', required: true },
    // Snapshot of the service name: incident history stays readable even if the service is later deleted.
    serviceName: { type: String, required: true },
    severity: { type: String, enum: INCIDENT_SEVERITIES, required: true },
    status: { type: String, enum: INCIDENT_STATUSES, required: true, default: 'open' },
    source: { type: String, enum: ['automated', 'manual'], required: true },
    trigger: { type: triggerSchema, default: null },
    /**
     * Duplicate guard. While an automated incident is active this holds the breached metric
     * (e.g. "cpu"); it is removed when the incident is resolved. A partial unique index on
     * (service, dedupeKey) then makes it impossible to store two active incidents for the same
     * service + metric, even if two evaluations run at the same moment.
     */
    dedupeKey: { type: String },
    timeline: { type: [timelineEntrySchema], default: [] },
    acknowledgedBy: { type: actorSchema, default: null },
    acknowledgedAt: { type: Date, default: null },
    resolvedBy: { type: actorSchema, default: null },
    resolvedAt: { type: Date, default: null },
    resolutionNote: { type: String, trim: true, maxlength: 2000, default: '' },
    createdBy: { type: actorSchema, required: true },
  },
  { timestamps: true },
);

incidentSchema.index(
  { service: 1, dedupeKey: 1 },
  { unique: true, partialFilterExpression: { dedupeKey: { $exists: true } }, name: 'one_active_incident_per_service_metric' },
);
// Incident list: filter by status, newest first.
incidentSchema.index({ status: 1, createdAt: -1 });
// Service detail page: incidents of one service, newest first.
incidentSchema.index({ service: 1, createdAt: -1 });

export type Incident = InferSchemaType<typeof incidentSchema>;
export type IncidentDocument = HydratedDocument<Incident>;
export const IncidentModel = model('Incident', incidentSchema);

export const formatIncidentNumber = (n: number) => `INC-${n}`;
