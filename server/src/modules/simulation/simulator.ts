import { ServiceModel } from '../services/service.model.js';
import { recordSample } from '../monitoring/ingest.js';
import type { MetricSample } from '../monitoring/evaluator.js';

/**
 * SIMULATED monitoring. CloudPulse does not connect to real cloud infrastructure; instead each
 * service has a "simulation profile" (baseline CPU, memory, latency, availability) and this module
 * produces samples that wobble around that baseline, like real telemetry does. The control panel
 * changes the baseline to stage incidents during a demo.
 */

export interface SimulationProfile {
  cpu: number;
  memory: number;
  responseTimeMs: number;
  available: boolean;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Baseline ± small random noise. `random` is injectable so tests are deterministic. */
export function generateSample(profile: SimulationProfile, random: () => number = Math.random): MetricSample {
  const jitter = (spread: number) => (random() * 2 - 1) * spread;
  return {
    cpu: clamp(profile.cpu + jitter(3), 0, 100),
    memory: clamp(profile.memory + jitter(1.5), 0, 100),
    responseTimeMs: Math.max(1, profile.responseTimeMs * (1 + jitter(0.1))),
    available: profile.available,
  };
}

interface SimulatorState {
  timer: NodeJS.Timeout | null;
  intervalMs: number;
  ticking: boolean;
  lastTickAt: Date | null;
}

const state: SimulatorState = { timer: null, intervalMs: 15000, ticking: false, lastTickAt: null };

/** One round: record a fresh sample for every service whose simulation is enabled. */
export async function runSimulationTick(): Promise<number> {
  // Skip if the previous tick is still running (e.g. slow database) instead of piling up work.
  if (state.ticking) return 0;
  state.ticking = true;
  try {
    const services = await ServiceModel.find({ 'simulation.enabled': true });
    for (const service of services) {
      // One failing service must not stop the others from being sampled this tick.
      try {
        await recordSample(service, generateSample(service.simulation), 'simulator');
      } catch (err) {
        console.error(`[simulator] sample failed for ${service.name}`, err);
      }
    }
    state.lastTickAt = new Date();
    return services.length;
  } catch (err) {
    console.error('[simulator] tick failed', err);
    return 0;
  } finally {
    state.ticking = false;
  }
}

export function startSimulator(intervalMs: number): void {
  stopSimulator();
  state.intervalMs = intervalMs;
  state.timer = setInterval(() => void runSimulationTick(), intervalMs);
  // Do not keep the Node process alive just for the simulator (allows clean shutdown).
  state.timer.unref();
}

export function stopSimulator(): void {
  if (state.timer) clearInterval(state.timer);
  state.timer = null;
}

export function getSimulatorStatus() {
  return { running: state.timer !== null, intervalMs: state.intervalMs, lastTickAt: state.lastTickAt };
}
