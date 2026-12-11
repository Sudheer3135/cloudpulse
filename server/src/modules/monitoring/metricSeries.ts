import { Types, type PipelineStage } from 'mongoose';
import { MetricModel } from './metric.model.js';

export type MetricRange = '1h' | '6h' | '24h';

const RANGES: Record<MetricRange, { hours: number; binMinutes: number }> = {
  '1h': { hours: 1, binMinutes: 1 }, // ~60 points
  '6h': { hours: 6, binMinutes: 10 }, // ~36 points
  '24h': { hours: 24, binMinutes: 30 }, // ~48 points
};

export interface MetricPoint {
  t: Date;
  avgCpu: number | null;
  maxCpu: number | null;
  avgMemory: number | null;
  maxMemory: number | null;
  avgResponseTimeMs: number | null;
  maxResponseTimeMs: number | null;
  availabilityPct: number;
  samples: number;
}

/** Only count readings from samples where the service was up; a down service has no meaningful CPU. */
const whenUp = (field: string) => ({ $cond: ['$available', field, null] });
const round1 = (expr: unknown) => ({ $round: [expr, 1] });

/**
 * Time-bucketed metric history for charts. Raw samples arrive every few seconds, so the database
 * groups them into fixed-size buckets ($dateTrunc) and returns averages and peaks per bucket.
 * Without serviceId it summarises the whole fleet (used by the dashboard).
 */
export async function getMetricSeries(range: MetricRange, serviceId?: Types.ObjectId | string): Promise<MetricPoint[]> {
  const { hours, binMinutes } = RANGES[range];
  const since = new Date(Date.now() - hours * 60 * 60 * 1000);
  const match: Record<string, unknown> = { recordedAt: { $gte: since } };
  if (serviceId) match.service = typeof serviceId === 'string' ? new Types.ObjectId(serviceId) : serviceId;

  const pipeline: PipelineStage[] = [
    { $match: match },
    {
      $group: {
        _id: { $dateTrunc: { date: '$recordedAt', unit: 'minute', binSize: binMinutes } },
        avgCpu: { $avg: whenUp('$cpu') },
        maxCpu: { $max: whenUp('$cpu') },
        avgMemory: { $avg: whenUp('$memory') },
        maxMemory: { $max: whenUp('$memory') },
        avgResponseTimeMs: { $avg: whenUp('$responseTimeMs') },
        maxResponseTimeMs: { $max: whenUp('$responseTimeMs') },
        samples: { $sum: 1 },
        upSamples: { $sum: { $cond: ['$available', 1, 0] } },
      },
    },
    { $sort: { _id: 1 } },
    {
      $project: {
        _id: 0,
        t: '$_id',
        avgCpu: round1('$avgCpu'),
        maxCpu: round1('$maxCpu'),
        avgMemory: round1('$avgMemory'),
        maxMemory: round1('$maxMemory'),
        avgResponseTimeMs: { $round: ['$avgResponseTimeMs', 0] },
        maxResponseTimeMs: { $round: ['$maxResponseTimeMs', 0] },
        availabilityPct: round1({ $multiply: [{ $divide: ['$upSamples', '$samples'] }, 100] }),
        samples: 1,
      },
    },
  ];
  return MetricModel.aggregate<MetricPoint>(pipeline);
}
