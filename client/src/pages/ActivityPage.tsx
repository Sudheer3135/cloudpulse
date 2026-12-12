import { useState } from 'react';
import { useActivity } from '@/queries/activity';
import type { Activity } from '@/lib/types';
import { Card } from '@/components/ui/Card';
import { ErrorState, PageHeader, Segmented, Skeleton } from '@/components/ui/States';
import { ActivityFeed } from './activity/ActivityFeed';

type Filter = Activity['entityType'] | 'all';

const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'incident', label: 'Incidents' },
  { value: 'service', label: 'Services' },
  { value: 'simulation', label: 'Simulation' },
] as const;

export function ActivityPage() {
  const [filter, setFilter] = useState<Filter>('all');
  const activity = useActivity(filter === 'all' ? '' : filter);

  return (
    <>
      <PageHeader title="Activity" description="Audit trail of changes to services and incidents, newest first." />
      <Card
        title="Timeline"
        action={<Segmented label="Filter activity" value={filter} options={FILTERS} onChange={setFilter} />}
        className="max-w-3xl"
      >
        {activity.isError ? (
          <ErrorState error={activity.error} onRetry={() => void activity.refetch()} />
        ) : activity.data ? (
          <ActivityFeed
            items={activity.data}
            hasMore={activity.hasNextPage}
            loadingMore={activity.isFetchingNextPage}
            onLoadMore={() => void activity.fetchNextPage()}
          />
        ) : (
          <Skeleton className="h-64" />
        )}
      </Card>
    </>
  );
}
