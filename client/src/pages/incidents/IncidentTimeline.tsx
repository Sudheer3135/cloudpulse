import { ArrowRightLeft, Bot, CircleDot, HeartPulse, MessageSquare, RotateCcw, TrendingUp } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { TimelineEntry, TimelineType } from '@/lib/types';
import { formatDateTime, timeAgo } from '@/lib/format';
import { cn } from '@/lib/cn';

const ENTRY_STYLE: Record<TimelineType, { icon: LucideIcon; tone: string; label: string }> = {
  created: { icon: CircleDot, tone: 'text-crit-ink', label: 'Opened' },
  status_changed: { icon: ArrowRightLeft, tone: 'text-accent', label: 'Status changed' },
  escalated: { icon: TrendingUp, tone: 'text-serious', label: 'Escalated' },
  metric_recovered: { icon: HeartPulse, tone: 'text-good', label: 'Metric recovered' },
  breach_returned: { icon: RotateCcw, tone: 'text-warn', label: 'Breach returned' },
  note: { icon: MessageSquare, tone: 'text-ink-2', label: 'Note' },
};

/** Chronological history of an incident: automated events and human actions. */
export function IncidentTimeline({ entries }: { entries: TimelineEntry[] }) {
  return (
    <ol aria-label="Incident timeline">
      {entries.map((entry, index) => {
        const style = ENTRY_STYLE[entry.type];
        const Icon = style.icon;
        const isLast = index === entries.length - 1;
        return (
          <li key={entry._id} className="relative flex gap-3 pb-5 last:pb-0">
            {!isLast && <span className="absolute top-8 bottom-0 left-[15px] w-px bg-line" aria-hidden />}
            <span className={cn('grid size-8 shrink-0 place-items-center rounded-full border border-line-strong bg-surface-2', style.tone)}>
              <Icon className="size-4" aria-hidden />
            </span>
            <div className="min-w-0 flex-1 pt-1">
              <p className="flex flex-wrap items-baseline gap-x-2 text-xs text-ink-3">
                <span className="font-medium text-ink-2">{style.label}</span>
                <span className="inline-flex items-center gap-1">
                  {entry.actor.id === null && <Bot className="size-3" aria-hidden />}
                  {entry.actor.name}
                </span>
                <time dateTime={entry.at} title={formatDateTime(entry.at)}>
                  · {timeAgo(entry.at)}
                </time>
              </p>
              <p
                className={cn(
                  'mt-1 text-sm break-words text-ink',
                  entry.type === 'note' && 'rounded-lg border border-line bg-canvas/60 px-3 py-2',
                )}
              >
                {entry.message}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
