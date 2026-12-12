import { Link } from 'react-router';
import { ArrowRightLeft, Bot, FlaskConical, Pencil, Plus, Siren, Trash2, TrendingUp, History } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { Activity, ActivityAction } from '@/lib/types';
import { formatDateTime, timeAgo } from '@/lib/format';
import { EmptyState } from '@/components/ui/States';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';

const ICONS: Record<ActivityAction, LucideIcon> = {
  'service.created': Plus,
  'service.updated': Pencil,
  'service.deleted': Trash2,
  'incident.created': Siren,
  'incident.status_changed': ArrowRightLeft,
  'incident.escalated': TrendingUp,
  'simulation.applied': FlaskConical,
};

/** Where an entry links to. Deleted services have no page, so their entries are plain text. */
function entityLink(item: Activity): string | null {
  if (item.entityType === 'incident') return `/incidents/${item.entityId}`;
  if (item.action === 'service.deleted') return null;
  return `/services/${item.entityId}`;
}

interface ActivityFeedProps {
  items: Activity[];
  compact?: boolean;
  /** Paging: the "Load more" button only shows while there are older entries to fetch. */
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
}

export function ActivityFeed({ items, compact, hasMore, loadingMore, onLoadMore }: ActivityFeedProps) {
  if (items.length === 0) return <EmptyState icon={<History className="size-4" />} title="No activity yet" />;

  return (
    <>
      <FeedList items={items} compact={compact} />
      {hasMore && onLoadMore && (
        <div className="mt-4 flex justify-center">
          <Button size="sm" loading={loadingMore} onClick={onLoadMore}>
            Load more
          </Button>
        </div>
      )}
    </>
  );
}

function FeedList({ items, compact }: { items: Activity[]; compact?: boolean }) {
  return (
    <ol className="relative">
      {items.map((item, index) => {
        const Icon = ICONS[item.action] ?? History;
        const link = entityLink(item);
        const isSystem = item.actor.id === null;
        return (
          <li key={item._id} className="relative flex gap-3 pb-4 last:pb-0">
            {index < items.length - 1 && <span className="absolute top-7 bottom-0 left-[13px] w-px bg-line" aria-hidden />}
            <span
              className={cn(
                'grid size-7 shrink-0 place-items-center rounded-full border border-line-strong bg-surface-2',
                item.action === 'incident.created' || item.action === 'incident.escalated' ? 'text-serious' : 'text-ink-3',
              )}
            >
              <Icon className="size-3.5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1 pt-0.5">
              <p className={cn('text-ink-2', compact ? 'line-clamp-2 text-[13px]' : 'text-sm')}>
                {link ? (
                  <Link to={link} className="font-mono text-ink hover:text-accent-strong">
                    {item.entityLabel}
                  </Link>
                ) : (
                  <span className="font-mono text-ink">{item.entityLabel}</span>
                )}{' '}
                <span>{stripLabel(item.message, item.entityLabel)}</span>
              </p>
              <p className="mt-0.5 flex items-center gap-1 text-xs text-ink-3">
                {isSystem && <Bot className="size-3" aria-hidden />}
                {item.actor.name} ·{' '}
                <time dateTime={item.createdAt} title={formatDateTime(item.createdAt)}>
                  {timeAgo(item.createdAt)}
                </time>
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** Messages often start with the label ("INC-1004 moved ..."); avoid printing it twice. */
function stripLabel(message: string, label: string) {
  return message.startsWith(label) ? message.slice(label.length).trimStart() : `— ${message}`;
}
