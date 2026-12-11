import { Link } from 'react-router';
import { ShieldCheck } from 'lucide-react';
import type { IncidentSummary } from '@/lib/types';
import { incidentNumber, timeAgo } from '@/lib/format';
import { IncidentStatusBadge, SeverityBadge } from '@/components/status/Badges';
import { EmptyState, Skeleton } from '@/components/ui/States';

export function RecentIncidents({ incidents }: { incidents?: IncidentSummary[] }) {
  if (!incidents) return <Skeleton className="mx-5 mb-5 h-40" />;
  if (incidents.length === 0) {
    return (
      <EmptyState
        icon={<ShieldCheck className="size-4" />}
        title="No incidents yet"
        description="Incidents appear here when a service breaches a threshold."
      />
    );
  }
  return (
    <ul className="divide-y divide-line border-t border-line">
      {incidents.map((incident) => (
        <li key={incident._id}>
          <Link
            to={`/incidents/${incident._id}`}
            className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-5 py-3 hover:bg-surface-2 sm:flex-nowrap"
          >
            <span className="w-[68px] shrink-0 font-mono text-xs text-ink-3">{incidentNumber(incident.number)}</span>
            <span className="min-w-0 flex-1 basis-full sm:basis-auto">
              <span className="block truncate text-sm text-ink">{incident.title}</span>
              <span className="text-xs text-ink-3">
                <span className="font-mono">{incident.serviceName}</span> · {timeAgo(incident.createdAt)}
              </span>
            </span>
            <SeverityBadge severity={incident.severity} />
            <span className="w-[124px]">
              <IncidentStatusBadge status={incident.status} />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
