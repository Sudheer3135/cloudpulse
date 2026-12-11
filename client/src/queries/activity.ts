import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api, qs } from '@/lib/api';
import type { Activity } from '@/lib/types';

export function useActivity(entityType?: Activity['entityType'] | '') {
  return useQuery({
    queryKey: ['activity', entityType ?? ''],
    queryFn: async () => (await api.get<{ data: Activity[] }>(`/activity${qs({ entityType, limit: 100 })}`)).data,
    placeholderData: keepPreviousData,
    refetchInterval: 15_000,
  });
}
