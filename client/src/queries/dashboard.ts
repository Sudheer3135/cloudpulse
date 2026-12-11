import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api, qs } from '@/lib/api';
import type { DashboardSummary, MetricPoint, MetricRange } from '@/lib/types';

export function useDashboardSummary() {
  return useQuery({
    queryKey: ['dashboard', 'summary'],
    queryFn: async () => (await api.get<{ data: DashboardSummary }>('/dashboard/summary')).data,
    refetchInterval: 10_000,
  });
}

export function useFleetTrends(range: MetricRange) {
  return useQuery({
    queryKey: ['dashboard', 'trends', range],
    queryFn: async () => (await api.get<{ data: MetricPoint[] }>(`/dashboard/trends${qs({ range })}`)).data,
    placeholderData: keepPreviousData,
    refetchInterval: 15_000,
  });
}
