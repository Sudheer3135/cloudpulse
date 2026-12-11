import type { HealthStatus } from '@/lib/types';
import { HealthBadge } from '@/components/status/Badges';

const ORDER: HealthStatus[] = ['healthy', 'warning', 'critical', 'unknown'];
const FILL: Record<HealthStatus, string> = { healthy: 'bg-good', warning: 'bg-warn', critical: 'bg-crit', unknown: 'bg-unknown' };

/** A single segmented bar (part-to-whole) with a labelled count per status underneath. */
export function HealthDistribution({ counts, total }: { counts: Record<HealthStatus, number>; total: number }) {
  const visible = ORDER.filter((status) => counts[status] > 0);
  return (
    <div>
      <div
        className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-surface-3"
        role="img"
        aria-label={ORDER.map((s) => `${counts[s]} ${s}`).join(', ')}
      >
        {visible.map((status) => (
          <div
            key={status}
            className={`${FILL[status]} h-full first:rounded-l-full last:rounded-r-full transition-[flex-grow] duration-500`}
            style={{ flexGrow: counts[status] }}
            title={`${counts[status]} ${status}`}
          />
        ))}
      </div>
      <ul className="mt-4 grid grid-cols-2 gap-x-8 gap-y-2.5">
        {ORDER.map((status) => (
          <li key={status} className="flex items-center justify-between gap-2">
            <HealthBadge status={status} plain />
            <span className="font-mono text-sm text-ink tabular">
              {counts[status]}
              <span className="ml-1 text-xs text-ink-3">{total ? `${Math.round((counts[status] / total) * 100)}%` : ''}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
