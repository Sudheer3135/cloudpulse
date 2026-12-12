import { afterEach, describe, expect, it, vi } from 'vitest';
import { ServiceModel } from '../../src/modules/services/service.model.js';
import { MetricModel } from '../../src/modules/monitoring/metric.model.js';
import { recordSample } from '../../src/modules/monitoring/ingest.js';
import { runSimulationTick } from '../../src/modules/simulation/simulator.js';

// Same module simulator.ts imports as '../monitoring/ingest.js' (both resolve to src/modules/monitoring/ingest.ts),
// so the simulator gets this version: it fails for 'broken-api' and records normally for everything else.
vi.mock('../../src/modules/monitoring/ingest.js', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../src/modules/monitoring/ingest.js')>();
  return {
    ...original,
    recordSample: vi.fn(async (...args: Parameters<typeof original.recordSample>) => {
      if (args[0].name === 'broken-api') throw new Error('simulated ingest failure');
      return original.recordSample(...args);
    }),
  };
});

describe('simulator tick', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('one failing service does not stop the others from being sampled', async () => {
    // Created directly: the HTTP create route records a first sample itself.
    const broken = await ServiceModel.create({ name: 'broken-api', team: 'Platform' });
    const healthy = await ServiceModel.create({ name: 'healthy-api', team: 'Platform' });
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(await runSimulationTick()).toBe(2);

    // The failing service came first, so the healthy one was only reached because the loop kept going.
    expect(vi.mocked(recordSample).mock.calls.map(([service]) => service.name)).toEqual(['broken-api', 'healthy-api']);
    expect(await MetricModel.countDocuments({ service: healthy._id })).toBe(1);
    expect(await MetricModel.countDocuments({ service: broken._id })).toBe(0);
    expect((await ServiceModel.findById(healthy._id).lean())!.status).toBe('healthy');
    expect((await ServiceModel.findById(broken._id).lean())!.status).toBe('unknown');

    expect(consoleError).toHaveBeenCalledOnce();
    expect(consoleError).toHaveBeenCalledWith(expect.stringContaining('broken-api'), expect.any(Error));
  });
});
