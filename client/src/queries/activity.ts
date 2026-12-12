import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { api, qs } from '@/lib/api';
import type { Activity, CursorPage } from '@/lib/types';

const PAGE_SIZE = 50;

/** Newest first; each page continues from the last id of the one before it. */
export function useActivity(entityType?: Activity['entityType'] | '') {
  return useInfiniteQuery({
    queryKey: ['activity', entityType ?? ''],
    queryFn: ({ pageParam }) => api.get<CursorPage<Activity>>(`/activity${qs({ entityType, limit: PAGE_SIZE, before: pageParam })}`),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.meta.nextCursor,
    select: (data) => data.pages.flatMap((page) => page.data),
    placeholderData: keepPreviousData,
    refetchInterval: 15_000,
  });
}
