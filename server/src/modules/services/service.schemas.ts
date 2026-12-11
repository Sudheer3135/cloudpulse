import { z } from 'zod';
import { ENVIRONMENTS, HEALTH_STATUSES } from './service.model.js';

const thresholdPair = (max: number) =>
  z
    .object({
      warning: z.number().positive('Must be greater than 0').max(max, `Must be at most ${max}`),
      critical: z.number().positive('Must be greater than 0').max(max, `Must be at most ${max}`),
    })
    .refine((pair) => pair.critical > pair.warning, {
      message: 'Critical threshold must be greater than the warning threshold',
      path: ['critical'],
    });

export const thresholdsSchema = z.object({
  cpu: thresholdPair(100),
  memory: thresholdPair(100),
  responseTimeMs: thresholdPair(60_000),
});

const name = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/, 'Use 3-50 lowercase letters, numbers and hyphens, e.g. payments-api');
const description = z.string().trim().max(500, 'Description must be at most 500 characters');
const team = z.string().trim().min(2, 'Team must be at least 2 characters').max(60, 'Team must be at most 60 characters');
const url = z.union([z.literal(''), z.url({ protocol: /^https?$/, error: 'Enter a valid http(s) URL' }).max(300)]);

export const createServiceSchema = z.object({
  name,
  description: description.default(''),
  environment: z.enum(ENVIRONMENTS),
  team,
  url: url.default(''),
  thresholds: thresholdsSchema.optional(),
});

/** PATCH: every field optional, but whatever is sent must be valid. */
export const updateServiceSchema = z
  .object({
    name: name.optional(),
    description: description.optional(),
    environment: z.enum(ENVIRONMENTS).optional(),
    team: team.optional(),
    url: url.optional(),
    thresholds: thresholdsSchema.optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { message: 'Provide at least one field to update' });

export const listServicesQuery = z.object({
  status: z.enum(HEALTH_STATUSES).optional(),
  environment: z.enum(ENVIRONMENTS).optional(),
  search: z.string().trim().max(60).optional(),
});

export const METRIC_RANGES = ['1h', '6h', '24h'] as const;
export const metricRangeQuery = z.object({ range: z.enum(METRIC_RANGES).default('1h') });
