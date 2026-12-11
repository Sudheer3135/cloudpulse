import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { Breach, HealthStatus, IncidentOutcome, Service } from '@/lib/types';
import { invalidateOperationalData } from './invalidate';

export type SimulatedService = Pick<
  Service,
  '_id' | 'name' | 'environment' | 'status' | 'breaches' | 'latestMetrics' | 'thresholds' | 'simulation'
>;

interface SimulationState {
  simulator: { running: boolean; intervalMs: number; lastTickAt: string | null };
  services: SimulatedService[];
}

export interface ApplyResult {
  service: SimulatedService;
  evaluation: { status: Exclude<HealthStatus, 'unknown'>; breaches: Breach[] };
  incidents: IncidentOutcome[];
}

export interface ProfileInput {
  cpu: number;
  memory: number;
  responseTimeMs: number;
  available: boolean;
}

export function useSimulation() {
  return useQuery({
    queryKey: ['simulation'],
    queryFn: async () => (await api.get<{ data: SimulationState }>('/simulation')).data,
    refetchInterval: 5_000,
  });
}

export function useApplyProfile() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ serviceId, profile }: { serviceId: string; profile: ProfileInput }) =>
      api.put<{ data: ApplyResult }>(`/simulation/services/${serviceId}`, { ...profile, enabled: true }),
    onSuccess: () => invalidateOperationalData(client),
  });
}

export function useSetSimulatorRunning() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (running: boolean) => api.patch('/simulation/simulator', { running }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['simulation'] }),
  });
}
