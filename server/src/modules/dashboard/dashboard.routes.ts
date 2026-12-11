import { Router, type Request, type Response } from 'express';
import { ServiceModel, HEALTH_STATUSES } from '../services/service.model.js';
import { IncidentModel, INCIDENT_SEVERITIES, INCIDENT_STATUSES } from '../incidents/incident.model.js';
import { ActivityModel } from '../activity/activity.model.js';
import { getMetricSeries } from '../monitoring/metricSeries.js';
import { metricRangeQuery } from '../services/service.schemas.js';
import { validate } from '../../utils/validate.js';

/** Turn [{ _id: 'healthy', count: 3 }] into { healthy: 3, warning: 0, ... } with every key present. */
function countsByKey<K extends string>(keys: readonly K[], rows: { _id: K; count: number }[]): Record<K, number> {
  const counts = Object.fromEntries(keys.map((key) => [key, 0])) as Record<K, number>;
  for (const row of rows) if (row._id in counts) counts[row._id] = row.count;
  return counts;
}

const MTTR_WINDOW_DAYS = 30;

/**
 * Every number on the dashboard is computed here from the database, nothing is hard-coded.
 * Counts use $group aggregations so MongoDB does the counting instead of loading every document.
 */
async function getSummary(_req: Request, res: Response) {
  const since = new Date(Date.now() - MTTR_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  const [serviceRows, statusRows, activeSeverityRows, mttrRows, recentIncidents, recentActivity] = await Promise.all([
    ServiceModel.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    IncidentModel.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    IncidentModel.aggregate([{ $match: { status: { $ne: 'resolved' } } }, { $group: { _id: '$severity', count: { $sum: 1 } } }]),
    IncidentModel.aggregate([
      { $match: { status: 'resolved', resolvedAt: { $gte: since } } },
      { $group: { _id: null, avgMs: { $avg: { $subtract: ['$resolvedAt', '$createdAt'] } }, count: { $sum: 1 } } },
    ]),
    IncidentModel.find().sort({ createdAt: -1 }).limit(6).select('number title serviceName severity status source createdAt').lean(),
    ActivityModel.find().sort({ createdAt: -1, _id: -1 }).limit(8).lean(),
  ]);

  const services = countsByKey(HEALTH_STATUSES, serviceRows);
  const incidents = countsByKey(INCIDENT_STATUSES, statusRows);
  const mttr = mttrRows[0] as { avgMs: number; count: number } | undefined;

  res.json({
    data: {
      services: { total: Object.values(services).reduce((a, b) => a + b, 0), ...services },
      incidents: {
        ...incidents,
        active: incidents.open + incidents.acknowledged + incidents.investigating,
        activeBySeverity: countsByKey(INCIDENT_SEVERITIES, activeSeverityRows),
        mttrMinutes: mttr ? Math.round(mttr.avgMs / 60000) : null,
        resolvedInWindow: mttr?.count ?? 0,
        mttrWindowDays: MTTR_WINDOW_DAYS,
      },
      recentIncidents,
      recentActivity,
    },
  });
}

async function getTrends(req: Request, res: Response) {
  const { range } = validate(metricRangeQuery, req.query);
  res.json({ data: await getMetricSeries(range), meta: { range } });
}

export const dashboardRoutes = Router();
dashboardRoutes.get('/summary', getSummary);
dashboardRoutes.get('/trends', getTrends);
