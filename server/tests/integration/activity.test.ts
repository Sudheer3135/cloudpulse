import { describe, expect, it } from 'vitest';
import { Types } from 'mongoose';
import { signedInAgent } from '../helpers/testApp.js';
import { ActivityModel } from '../../src/modules/activity/activity.model.js';

/** Inserts entries at the given times; returns their ids newest first, as the feed orders them. */
async function seedActivity(times: Date[]) {
  const docs = await ActivityModel.create(
    times.map((createdAt, i) => ({
      action: 'service.updated' as const,
      entityType: 'service' as const,
      entityId: new Types.ObjectId(),
      entityLabel: `svc-${i}`,
      message: `svc-${i} updated`,
      actor: { id: null, name: 'System' },
      createdAt,
    })),
  );
  return docs
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || String(b._id).localeCompare(String(a._id)))
    .map((d) => String(d._id));
}

describe('GET /api/activity cursor pagination', () => {
  it('pages through 3 pages newest first, ending with a null cursor', async () => {
    const agent = await signedInAgent();
    const base = Date.parse('2026-12-01T10:00:00Z');
    // The 2nd and 3rd newest share a timestamp and straddle the first page boundary, so the _id tie-breaker matters.
    const expected = await seedActivity([5, 4, 4, 2, 1].map((m) => new Date(base + m * 60_000)));

    const page1 = await agent.get('/api/activity').query({ limit: 2 });
    expect(page1.status).toBe(200);
    expect(page1.body.data.map((a: { _id: string }) => a._id)).toEqual(expected.slice(0, 2));
    expect(page1.body.meta.nextCursor).toBe(expected[1]);
    expect(page1.body.data[1].createdAt).toBe(new Date(base + 4 * 60_000).toISOString()); // seeded times were kept

    const page2 = await agent.get('/api/activity').query({ limit: 2, before: page1.body.meta.nextCursor });
    expect(page2.status).toBe(200);
    expect(page2.body.data.map((a: { _id: string }) => a._id)).toEqual(expected.slice(2, 4));
    expect(page2.body.meta.nextCursor).toBe(expected[3]);

    const page3 = await agent.get('/api/activity').query({ limit: 2, before: page2.body.meta.nextCursor });
    expect(page3.status).toBe(200);
    expect(page3.body.data.map((a: { _id: string }) => a._id)).toEqual(expected.slice(4));
    expect(page3.body.meta.nextCursor).toBeNull();
  });

  it('rejects a malformed cursor', async () => {
    const agent = await signedInAgent();
    const res = await agent.get('/api/activity').query({ before: 'not-an-id' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details).toEqual([expect.objectContaining({ field: 'before' })]);
  });
});
