import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, qs } from '@/lib/api';
import type { Environment, HealthStatus, IncidentOutcome, MetricPoint, MetricRange, Service, ServiceDetail, Thresholds } from '@/lib/types';
import { invalidateOperationalData } from './invalidate';

export interface ServiceFilters {
  search?: string;
  status?: HealthStatus | '';
  environment?: Environment | '';
}

export interface ServiceInput {
  name: string;
  description: string;
  environment: Environment;
  team: string;
  url: string;
  thresholds: Thresholds;
}

export function useServices(filters: ServiceFilters = {}) {
  return useQuery({
    queryKey: ['services', filters],
    queryFn: async () => (await api.get<{ data: Service[] }>(`/services${qs({ ...filters })}`)).data,
    placeholderData: keepPreviousData,
    refetchInterval: 15_000,
  });
}

export function useService(id: string) {
  return useQuery({
    queryKey: ['service', id],
    queryFn: async () => (await api.get<{ data: ServiceDetail }>(`/services/${id}`)).data,
    refetchInterval: 10_000,
  });
}

export function useServiceMetrics(id: string, range: MetricRange) {
  return useQuery({
    queryKey: ['service', id, 'metrics', range],
    queryFn: async () => (await api.get<{ data: MetricPoint[] }>(`/services/${id}/metrics${qs({ range })}`)).data,
    placeholderData: keepPreviousData,
    refetchInterval: 15_000,
  });
}

export function useCreateService() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: ServiceInput) => api.post<{ data: Service }>('/services', input),
    onSuccess: () => invalidateOperationalData(client),
  });
}

export function useUpdateService(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: Partial<ServiceInput>) =>
      api.patch<{ data: Service; meta: { changed: string[]; incidents?: IncidentOutcome[] } }>(`/services/${id}`, input),
    onSuccess: () => invalidateOperationalData(client),
  });
}

export function useDeleteService() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/services/${id}`),
    onSuccess: (_data, id) => {
      client.removeQueries({ queryKey: ['service', id] });
      return invalidateOperationalData(client);
    },
  });
}
