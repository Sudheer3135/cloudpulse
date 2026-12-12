import { afterEach, describe, expect, it, vi } from 'vitest';
import type TestAgent from 'supertest/lib/agent.js';
import { normalProfile, signedInAgent, validService } from '../helpers/testApp.js';
import { IncidentModel } from '../../src/modules/incidents/incident.model.js';
import { ServiceModel } from '../../src/modules/services/service.model.js';
import { ActivityModel } from '../../src/modules/activity/activity.model.js';
import { reconcileIncidents } from '../../src/modules/incidents/incidentEngine.js';

async function setUp() {
  const agent = await signedInAgent();
  const created = await agent.post('/api/services').send(validService());
  const serviceId: string = created.body.data._id;
  const simulate = (values: Partial<typeof normalProfile>) =>
    agent.put(`/api/simulation/services/${serviceId}`).send({ ...normalProfile, ...values });
  return { agent, serviceId, simulate };
}

const setStatus = (agent: TestAgent, id: string, status: string, note?: string) =>
  agent.patch(`/api/incidents/${id}/status`).send({ status, note });

describe('monitoring -> incident generation', () => {
  it('a critical CPU breach marks the service critical and opens one automated incident', async () => {
    const { agent, serviceId, simulate } = await setUp();
    const res = await simulate({ cpu: 95 });

    expect(res.status).toBe(200);
    expect(res.body.data.evaluation.status).toBe('critical');
    expect(res.body.data.service.status).toBe('critical');
    expect(res.body.data.incidents).toEqual([expect.objectContaining({ action: 'created', metric: 'cpu', number: 'INC-1001' })]);

    const incident = await IncidentModel.findOne({ service: serviceId }).lean();
    expect(incident).toMatchObject({
      number: 1001,
      severity: 'critical',
      status: 'open',
      source: 'automated',
      dedupeKey: 'cpu',
      serviceName: 'payments-api',
      trigger: { metric: 'cpu', level: 'critical', value: 95, threshold: 90, breachCount: 1 },
    });
    expect(incident?.timeline[0]?.type).toBe('created');
    expect(await ActivityModel.countDocuments({ action: 'incident.created' })).toBe(1);

    const summary = await agent.get('/api/dashboard/summary');
    expect(summary.body.data.services).toMatchObject({ total: 1, critical: 1, healthy: 0 });
    expect(summary.body.data.incidents).toMatchObject({ open: 1, active: 1 });
  });

  it('repeated breaches are folded into the same incident (no duplicates)', async () => {
    const { serviceId, simulate } = await setUp();
    await simulate({ cpu: 95 });
    const second = await simulate({ cpu: 97 });
    await simulate({ cpu: 96 });

    expect(second.body.data.incidents).toEqual([expect.objectContaining({ action: 'updated' })]);
    const incidents = await IncidentModel.find({ service: serviceId }).lean();
    expect(incidents).toHaveLength(1);
    expect(incidents[0]!.trigger).toMatchObject({ breachCount: 3, lastValue: 96, value: 95 });
    expect(incidents[0]!.timeline).toHaveLength(1); // repeats do not spam the timeline
  });

  it('opens separate incidents for different metrics on the same service', async () => {
    const { serviceId, simulate } = await setUp();
    await simulate({ cpu: 95, memory: 80 });
    const incidents = await IncidentModel.find({ service: serviceId }).sort({ number: 1 }).lean();
    expect(incidents.map((i) => [i.dedupeKey, i.severity])).toEqual([
      ['cpu', 'critical'],
      ['memory', 'medium'],
    ]);
  });

  it('escalates a warning incident to critical when the breach gets worse', async () => {
    const { serviceId, simulate } = await setUp();
    await simulate({ cpu: 75 });
    const res = await simulate({ cpu: 92 });

    expect(res.body.data.incidents).toEqual([expect.objectContaining({ action: 'escalated' })]);
    const incident = await IncidentModel.findOne({ service: serviceId }).lean();
    expect(incident).toMatchObject({ severity: 'critical', title: expect.stringContaining('critical') });
    expect(incident!.timeline.map((t) => t.type)).toEqual(['created', 'escalated']);

    // It never auto-downgrades.
    await simulate({ cpu: 75 });
    expect((await IncidentModel.findById(incident!._id).lean())!.severity).toBe('critical');
  });

  it('notes recovery once but leaves the incident open for a human to resolve', async () => {
    const { serviceId, simulate } = await setUp();
    await simulate({ cpu: 95 });
    const recovered = await simulate({ cpu: 30 });
    await simulate({ cpu: 31 });

    expect(recovered.body.data.service.status).toBe('healthy');
    expect(recovered.body.data.incidents).toEqual([expect.objectContaining({ action: 'recovered' })]);
    const incident = await IncidentModel.findOne({ service: serviceId }).lean();
    expect(incident!.status).toBe('open');
    expect(incident!.timeline.filter((t) => t.type === 'metric_recovered')).toHaveLength(1);

    // If it breaches again before resolution, the same incident records that the breach returned.
    const again = await simulate({ cpu: 94 });
    expect(again.body.data.incidents).toEqual([expect.objectContaining({ action: 'breach_returned' })]);
    expect(await IncidentModel.countDocuments({ service: serviceId })).toBe(1);
  });

  it('an outage opens an availability incident', async () => {
    const { simulate } = await setUp();
    const res = await simulate({ available: false });
    expect(res.body.data.incidents[0]).toMatchObject({ action: 'created', metric: 'availability' });
    expect(await IncidentModel.findOne({ dedupeKey: 'availability' }).lean()).toMatchObject({ title: 'payments-api is unavailable' });
  });

  it('the database index blocks duplicates even when evaluations race', async () => {
    const { serviceId } = await setUp();
    const service = (await ServiceModel.findById(serviceId))!;
    const evaluation = {
      status: 'critical' as const,
      breaches: [{ metric: 'cpu' as const, level: 'critical' as const, value: 95, threshold: 90 }],
    };

    // Five evaluations at the same moment: all see "no active incident" and try to create one.
    await Promise.all(Array.from({ length: 5 }, () => reconcileIncidents(service, evaluation)));

    const incidents = await IncidentModel.find({ service: serviceId }).lean();
    expect(incidents).toHaveLength(1);
    expect(incidents[0]!.trigger!.breachCount).toBe(5);
  });
});

describe('incident lifecycle', () => {
  it('runs the full open -> acknowledged -> investigating -> resolved workflow', async () => {
    const { agent, simulate } = await setUp();
    await simulate({ cpu: 95 });
    const id = (await agent.get('/api/incidents')).body.data[0]._id;

    const ack = await setStatus(agent, id, 'acknowledged');
    expect(ack.status).toBe(200);
    expect(ack.body.data).toMatchObject({ status: 'acknowledged', acknowledgedBy: { name: 'Test engineer' } });

    expect((await setStatus(agent, id, 'investigating', 'Checking a bad deploy')).body.data.status).toBe('investigating');

    const resolved = await setStatus(agent, id, 'resolved', 'Rolled back release 2.4.1');
    expect(resolved.status).toBe(200);
    expect(resolved.body.data).toMatchObject({ status: 'resolved', resolutionNote: 'Rolled back release 2.4.1' });
    expect(resolved.body.data.resolvedAt).toBeTruthy();
    expect(resolved.body.data.dedupeKey).toBeUndefined();

    const detail = await agent.get(`/api/incidents/${id}`);
    expect(detail.body.data.timeline.map((t: { type: string }) => t.type)).toEqual([
      'created',
      'status_changed',
      'status_changed',
      'status_changed',
    ]);
    expect(detail.body.data.serviceDetails.name).toBe('payments-api');
    expect(await ActivityModel.countDocuments({ action: 'incident.status_changed' })).toBe(3);

    const summary = await agent.get('/api/dashboard/summary');
    expect(summary.body.data.incidents).toMatchObject({ resolved: 1, active: 0, resolvedInWindow: 1 });
    expect(summary.body.data.incidents.mttrMinutes).toBeTypeOf('number');
  });

  it('rejects invalid transitions with 409 and missing resolution notes with 400', async () => {
    const { agent, simulate } = await setUp();
    await simulate({ cpu: 95 });
    const id = (await agent.get('/api/incidents')).body.data[0]._id;

    const skip = await setStatus(agent, id, 'resolved', 'note');
    expect(skip.status).toBe(409);
    expect(skip.body.error.code).toBe('INVALID_STATUS_TRANSITION');

    await setStatus(agent, id, 'acknowledged');
    const noNote = await setStatus(agent, id, 'resolved');
    expect(noNote.status).toBe(400);

    expect((await setStatus(agent, id, 'bogus')).status).toBe(400);
    expect((await IncidentModel.findById(id).lean())!.status).toBe('acknowledged');
  });

  it('after resolution, a new breach opens a NEW incident', async () => {
    const { agent, serviceId, simulate } = await setUp();
    await simulate({ cpu: 95 });
    const first = (await agent.get('/api/incidents')).body.data[0]._id;
    await setStatus(agent, first, 'acknowledged');
    await setStatus(agent, first, 'resolved', 'Fixed');

    const res = await simulate({ cpu: 96 });
    expect(res.body.data.incidents[0]).toMatchObject({ action: 'created', number: 'INC-1002' });
    expect(await IncidentModel.countDocuments({ service: serviceId })).toBe(2);
  });

  it('creates manual incidents and accepts timeline notes', async () => {
    const { agent, serviceId } = await setUp();
    const res = await agent.post('/api/incidents').send({ title: 'Customers report slow checkout', serviceId, severity: 'high' });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ source: 'manual', status: 'open', serviceName: 'payments-api', number: 1001 });
    expect(res.body.data.dedupeKey).toBeUndefined();

    const note = await agent.post(`/api/incidents/${res.body.data._id}/notes`).send({ message: 'Asked support for affected order ids' });
    expect(note.status).toBe(201);
    expect(note.body.data.timeline.at(-1)).toMatchObject({ type: 'note', actor: { name: 'Test engineer' } });

    const invalid = await agent.post('/api/incidents').send({ title: 'x', serviceId: 'nope', severity: 'urgent' });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.details.map((d: { field: string }) => d.field)).toEqual(
      expect.arrayContaining(['title', 'serviceId', 'severity']),
    );
    const missingService = await agent
      .post('/api/incidents')
      .send({ title: 'Valid title', serviceId: '64b7f9f9f9f9f9f9f9f9f9f9', severity: 'low' });
    expect(missingService.status).toBe(400);
  });

  it('filters, searches and paginates the incident list', async () => {
    const { agent, serviceId, simulate } = await setUp();
    await simulate({ cpu: 95, memory: 80 }); // INC-1001 cpu critical, INC-1002 memory medium
    await agent.post('/api/incidents').send({ title: 'Manual report about refunds', serviceId, severity: 'low' }); // INC-1003

    const active = await agent.get('/api/incidents?status=active');
    expect(active.body.meta.total).toBe(3);

    const critical = await agent.get('/api/incidents?severity=critical');
    expect(critical.body.data.map((i: { number: number }) => i.number)).toEqual([1001]);

    expect((await agent.get('/api/incidents?search=refunds')).body.data).toHaveLength(1);
    expect((await agent.get('/api/incidents?search=INC-1002')).body.data[0].number).toBe(1002);

    const page2 = await agent.get('/api/incidents?limit=2&page=2');
    expect(page2.body.meta).toMatchObject({ page: 2, limit: 2, total: 3, totalPages: 2 });
    expect(page2.body.data).toHaveLength(1);

    expect((await agent.get('/api/incidents?limit=500')).status).toBe(400);
  });
});

describe('stale snapshot: incident resolved during an evaluation', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /**
   * Replays the race deterministically: read the active incidents the way reconcileIncidents does,
   * resolve the incident through the API, then make the engine's next read return that stale snapshot,
   * as if the user resolved it while the evaluation was running.
   */
  async function resolveAfterSnapshot(...samples: Partial<typeof normalProfile>[]) {
    const { agent, serviceId, simulate } = await setUp();
    for (const sample of samples) await simulate(sample);
    const service = (await ServiceModel.findById(serviceId))!;

    const stale = await IncidentModel.find({ service: serviceId, dedupeKey: { $exists: true } });
    expect(stale.map((i) => i.dedupeKey)).toEqual(['cpu']);
    const snapshot = stale[0]!;
    const incidentId = snapshot.id as string;

    await setStatus(agent, incidentId, 'acknowledged');
    expect((await setStatus(agent, incidentId, 'resolved', 'Fixed while the monitor was evaluating')).status).toBe(200);

    vi.spyOn(IncidentModel, 'find').mockResolvedValueOnce(stale as never);
    return { serviceId, service, incidentId, snapshot };
  }

  const cpuBreach = (value: number) => ({
    status: 'critical' as const,
    breaches: [{ metric: 'cpu' as const, level: 'critical' as const, value, threshold: 90 }],
  });

  it('a worse breach opens a new incident instead of escalating the resolved one', async () => {
    const { serviceId, service, incidentId } = await resolveAfterSnapshot({ cpu: 75 });

    const outcomes = await reconcileIncidents(service, cpuBreach(95));

    expect(outcomes).toEqual([expect.objectContaining({ action: 'created', metric: 'cpu', number: 'INC-1002' })]);
    const resolved = (await IncidentModel.findById(incidentId).lean())!;
    expect(resolved).toMatchObject({
      severity: 'medium',
      status: 'resolved',
      trigger: { level: 'warning', breachCount: 1, lastValue: 75 },
    });
    expect(resolved.dedupeKey).toBeUndefined();
    expect(resolved.timeline.map((t) => t.type)).toEqual(['created', 'status_changed', 'status_changed']); // no 'escalated'

    const fresh = await IncidentModel.findOne({ service: serviceId, dedupeKey: 'cpu' }).lean();
    expect(fresh).toMatchObject({
      number: 1002,
      status: 'open',
      severity: 'critical',
      trigger: { level: 'critical', value: 95, breachCount: 1, recovered: false },
    });
    expect(await IncidentModel.countDocuments({ service: serviceId })).toBe(2);
  });

  it('a returning breach does not touch a recovered incident that was resolved', async () => {
    const { serviceId, service, incidentId, snapshot } = await resolveAfterSnapshot({ cpu: 95 }, { cpu: 30 });
    expect(snapshot.trigger?.recovered).toBe(true);

    const outcomes = await reconcileIncidents(service, cpuBreach(94));

    expect(outcomes).toEqual([expect.objectContaining({ action: 'created', metric: 'cpu', number: 'INC-1002' })]);
    const resolved = (await IncidentModel.findById(incidentId).lean())!;
    expect(resolved.trigger).toMatchObject({ recovered: true, breachCount: 1 });
    expect(resolved.timeline.map((t) => t.type)).toEqual(['created', 'metric_recovered', 'status_changed', 'status_changed']);
    expect(await IncidentModel.countDocuments({ service: serviceId, dedupeKey: 'cpu', status: 'open' })).toBe(1);
  });

  it('a recovery is not noted on an incident that was resolved', async () => {
    const { serviceId, service, incidentId } = await resolveAfterSnapshot({ cpu: 95 });

    const outcomes = await reconcileIncidents(service, { status: 'healthy', breaches: [] });

    expect(outcomes).toEqual([]);
    const resolved = (await IncidentModel.findById(incidentId).lean())!;
    expect(resolved.trigger!.recovered).toBe(false);
    expect(resolved.timeline.map((t) => t.type)).toEqual(['created', 'status_changed', 'status_changed']); // no 'metric_recovered'
    expect(await IncidentModel.countDocuments({ service: serviceId })).toBe(1);
  });
});
