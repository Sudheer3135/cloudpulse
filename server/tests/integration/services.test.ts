import { describe, expect, it } from 'vitest';
import { signedInAgent, validService } from '../helpers/testApp.js';
import { ServiceModel } from '../../src/modules/services/service.model.js';
import { MetricModel } from '../../src/modules/monitoring/metric.model.js';
import { ActivityModel } from '../../src/modules/activity/activity.model.js';

describe('services API', () => {
  it('creates a service, takes a first sample and records activity', async () => {
    const agent = await signedInAgent();
    const res = await agent.post('/api/services').send(validService({ name: '  Payments-API ' }));

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ name: 'payments-api', environment: 'production', status: 'healthy' });
    expect(res.body.data.latestMetrics.cpu).toBeTypeOf('number');

    expect(await ServiceModel.countDocuments()).toBe(1);
    expect(await MetricModel.countDocuments({ service: res.body.data._id })).toBe(1);
    expect(await ActivityModel.findOne({ action: 'service.created' }).lean()).toMatchObject({ entityLabel: 'payments-api' });
  });

  it('applies default thresholds when none are given', async () => {
    const agent = await signedInAgent();
    const { thresholds: _omit, ...withoutThresholds } = validService();
    const res = await agent.post('/api/services').send(withoutThresholds);
    expect(res.status).toBe(201);
    expect(res.body.data.thresholds.cpu).toEqual({ warning: 70, critical: 90 });
  });

  it.each([
    ['invalid name', { name: 'Payments API!' }, 'name'],
    ['unknown environment', { environment: 'moon' }, 'environment'],
    ['bad url', { url: 'ftp://x' }, 'url'],
    [
      'critical <= warning',
      { thresholds: { ...validService().thresholds, cpu: { warning: 90, critical: 80 } } },
      'thresholds.cpu.critical',
    ],
    [
      'cpu threshold over 100%',
      { thresholds: { ...validService().thresholds, cpu: { warning: 70, critical: 120 } } },
      'thresholds.cpu.critical',
    ],
  ])('rejects %s with a field error', async (_label, override, field) => {
    const agent = await signedInAgent();
    const res = await agent.post('/api/services').send(validService(override));
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d: { field: string }) => d.field)).toContain(field);
  });

  it('rejects a duplicate name with 409', async () => {
    const agent = await signedInAgent();
    await agent.post('/api/services').send(validService());
    const res = await agent.post('/api/services').send(validService());
    expect(res.status).toBe(409);
    expect(res.body.error.message).toContain('payments-api');
  });

  it('lists with filters and search, including active incident counts', async () => {
    const agent = await signedInAgent();
    await agent.post('/api/services').send(validService());
    await agent.post('/api/services').send(validService({ name: 'search-api', team: 'Discovery', environment: 'staging' }));

    const all = await agent.get('/api/services');
    expect(all.body.data.map((s: { name: string }) => s.name)).toEqual(['payments-api', 'search-api']);
    expect(all.body.data[0].activeIncidentCount).toBe(0);

    const staging = await agent.get('/api/services?environment=staging');
    expect(staging.body.data).toHaveLength(1);

    const byTeam = await agent.get('/api/services?search=disc');
    expect(byTeam.body.data.map((s: { name: string }) => s.name)).toEqual(['search-api']);

    // Regex characters in search are treated literally, not as a pattern.
    expect((await agent.get('/api/services?search=.*')).body.data).toHaveLength(0);
    expect((await agent.get('/api/services?status=bogus')).status).toBe(400);
  });

  it('updates fields and re-evaluates health immediately when thresholds change', async () => {
    const agent = await signedInAgent();
    const created = await agent.post('/api/services').send(validService());
    const id = created.body.data._id;
    await agent.put(`/api/simulation/services/${id}`).send({ cpu: 60, memory: 40, responseTimeMs: 150, available: true });

    const res = await agent.patch(`/api/services/${id}`).send({
      team: 'Core Payments',
      thresholds: { ...validService().thresholds, cpu: { warning: 50, critical: 80 } },
    });

    expect(res.status).toBe(200);
    expect(res.body.meta.changed).toEqual(expect.arrayContaining(['team', 'thresholds']));
    expect(res.body.data.status).toBe('warning'); // 60% CPU is now above the new 50% warning threshold
    expect(res.body.meta.incidents[0]).toMatchObject({ action: 'created', metric: 'cpu' });
  });

  it('returns 404 for a missing service and 400 for a malformed id', async () => {
    const agent = await signedInAgent();
    expect((await agent.get('/api/services/64b7f9f9f9f9f9f9f9f9f9f9')).status).toBe(404);
    const bad = await agent.get('/api/services/not-an-id');
    expect(bad.status).toBe(400);
    expect(bad.body.error.details[0].field).toBe('id');
  });

  it('only admins can delete, and never while incidents are active', async () => {
    const engineer = await signedInAgent('engineer');
    const admin = await signedInAgent('admin');
    const created = await engineer.post('/api/services').send(validService());
    const id = created.body.data._id;

    const forbidden = await engineer.delete(`/api/services/${id}`);
    expect(forbidden.status).toBe(403);

    // Open an incident, then try to delete.
    await engineer.put(`/api/simulation/services/${id}`).send({ cpu: 95, memory: 40, responseTimeMs: 150, available: true });
    const blocked = await admin.delete(`/api/services/${id}`);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.message).toMatch(/active incident/);

    // Resolve it, then delete succeeds and metrics are cleaned up.
    const incident = (await admin.get('/api/incidents')).body.data[0];
    await admin.patch(`/api/incidents/${incident._id}/status`).send({ status: 'acknowledged' });
    await admin.patch(`/api/incidents/${incident._id}/status`).send({ status: 'resolved', note: 'Scaled out' });

    const deleted = await admin.delete(`/api/services/${id}`);
    expect(deleted.status).toBe(204);
    expect(await ServiceModel.countDocuments()).toBe(0);
    expect(await MetricModel.countDocuments()).toBe(0);
    // Incident history is kept and still readable through the service name snapshot.
    const history = await admin.get(`/api/incidents/${incident._id}`);
    expect(history.body.data).toMatchObject({ serviceName: 'payments-api', serviceDetails: null });
  });

  it('returns bucketed metric history', async () => {
    const agent = await signedInAgent();
    const created = await agent.post('/api/services').send(validService());
    const res = await agent.get(`/api/services/${created.body.data._id}/metrics?range=1h`);
    expect(res.status).toBe(200);
    expect(res.body.data[0]).toMatchObject({ samples: 1, availabilityPct: 100 });
    expect((await agent.get(`/api/services/${created.body.data._id}/metrics?range=7d`)).status).toBe(400);
  });
});
