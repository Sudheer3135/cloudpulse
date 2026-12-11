import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ChevronLeft, ChevronRight, Plus, Search, ShieldCheck, X } from 'lucide-react';
import { useIncidents, type IncidentFilters } from '@/queries/incidents';
import { useServices } from '@/queries/services';
import type { IncidentSeverity, IncidentSummary } from '@/lib/types';
import { formatDuration, incidentNumber, timeAgo, formatDateTime } from '@/lib/format';
import { useDebounced } from '@/lib/useDebounced';
import { useNow } from '@/lib/useNow';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input, Select } from '@/components/ui/Field';
import { EmptyState, ErrorState, PageHeader, Segmented, Skeleton } from '@/components/ui/States';
import { IncidentStatusBadge, SeverityBadge, SourceBadge } from '@/components/status/Badges';
import { CreateIncidentDialog } from './incidents/CreateIncidentDialog';

const STATUS_TABS = [
  { value: 'active', label: 'Active' },
  { value: 'open', label: 'Open' },
  { value: 'acknowledged', label: 'Acknowledged' },
  { value: 'investigating', label: 'Investigating' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'all', label: 'All' },
] as const;
type StatusTab = (typeof STATUS_TABS)[number]['value'];
const PAGE_SIZE = 15;

export function IncidentsPage() {
  const [params, setParams] = useSearchParams();
  const [reporting, setReporting] = useState(false);
  const [search, setSearch] = useState(params.get('search') ?? '');
  const debouncedSearch = useDebounced(search.trim(), 250);

  // No ?status means "active" (the usual view); ?status= (empty) or "all" means every status.
  const rawStatus = params.get('status');
  const tab: StatusTab = rawStatus === null ? 'active' : rawStatus === '' ? 'all' : (rawStatus as StatusTab);
  const severity = (params.get('severity') ?? '') as IncidentSeverity | '';
  const serviceId = params.get('serviceId') ?? undefined;
  const page = Math.max(1, Number(params.get('page')) || 1);

  const filters: IncidentFilters = {
    status: tab === 'all' ? '' : tab,
    severity,
    serviceId,
    search: debouncedSearch,
    page,
    limit: PAGE_SIZE,
  };
  const incidents = useIncidents(filters);
  const services = useServices();
  const serviceName = serviceId ? (services.data?.find((s) => s._id === serviceId)?.name ?? 'selected service') : null;

  const update = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    if (!('page' in changes)) next.delete('page'); // any filter change goes back to page 1
    setParams(next, { replace: true });
  };

  return (
    <>
      <PageHeader
        title="Incidents"
        description="Automated and manually reported incidents across all services."
        actions={
          <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setReporting(true)}>
            Report incident
          </Button>
        }
      />

      <Card flush>
        <div className="space-y-3 border-b border-line p-3">
          <div className="overflow-x-auto">
            <Segmented
              label="Filter by status"
              value={tab}
              options={STATUS_TABS}
              onChange={(v) => update({ status: v === 'active' ? null : v })}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <div className="relative min-w-48 flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
              <Input
                aria-label="Search incidents"
                placeholder="Search title, service or INC number"
                className="pl-9"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  if (page !== 1) update({ page: null });
                }}
              />
            </div>
            <Select
              aria-label="Filter by severity"
              className="w-auto"
              value={severity}
              onChange={(e) => update({ severity: e.target.value || null })}
            >
              <option value="">All severities</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </Select>
            {serviceName && (
              <span className="inline-flex h-9 items-center gap-1 rounded-lg border border-line-strong bg-surface-2 pr-1 pl-3 text-xs">
                Service: <span className="font-mono">{serviceName}</span>
                <button
                  type="button"
                  onClick={() => update({ serviceId: null })}
                  className="rounded p-1 text-ink-3 hover:text-ink"
                  aria-label="Remove service filter"
                >
                  <X className="size-3.5" />
                </button>
              </span>
            )}
          </div>
        </div>

        {incidents.isError ? (
          <ErrorState error={incidents.error} onRetry={() => void incidents.refetch()} />
        ) : !incidents.data ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-12" />
            ))}
          </div>
        ) : incidents.data.data.length === 0 ? (
          <EmptyState
            icon={<ShieldCheck className="size-4" />}
            title={tab === 'active' && !severity && !debouncedSearch ? 'No active incidents' : 'No incidents match these filters'}
            description={
              tab === 'active' ? 'All quiet. New incidents appear automatically when a service breaches a threshold.' : undefined
            }
          />
        ) : (
          <>
            <IncidentTable incidents={incidents.data.data} />
            <Pagination
              page={incidents.data.meta.page}
              totalPages={incidents.data.meta.totalPages}
              total={incidents.data.meta.total}
              onPage={(p) => update({ page: p === 1 ? null : String(p) })}
            />
          </>
        )}
      </Card>

      <CreateIncidentDialog open={reporting} onClose={() => setReporting(false)} defaultServiceId={serviceId} />
    </>
  );
}

function IncidentTable({ incidents }: { incidents: IncidentSummary[] }) {
  const now = useNow();
  return (
    <>
      {/* Phones: stacked cards */}
      <ul className="divide-y divide-line md:hidden">
        {incidents.map((incident) => (
          <li key={incident._id}>
            <Link to={`/incidents/${incident._id}`} className="block px-4 py-3 hover:bg-surface-2">
              <span className="flex items-center justify-between text-xs text-ink-3">
                <span className="font-mono">
                  {incidentNumber(incident.number)} · {incident.serviceName}
                </span>
                {timeAgo(incident.createdAt)}
              </span>
              <span className="mt-1 block text-sm text-ink">{incident.title}</span>
              <span className="mt-2 flex flex-wrap gap-2">
                <SeverityBadge severity={incident.severity} />
                <IncidentStatusBadge status={incident.status} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[900px] text-left">
          <thead className="text-xs text-ink-3">
            <tr className="border-b border-line">
              <th scope="col" className="px-4 py-2.5 font-normal">
                Incident
              </th>
              <th scope="col" className="px-4 py-2.5 font-normal">
                Service
              </th>
              <th scope="col" className="px-4 py-2.5 font-normal">
                Severity
              </th>
              <th scope="col" className="px-4 py-2.5 font-normal">
                Status
              </th>
              <th scope="col" className="px-4 py-2.5 font-normal">
                Source
              </th>
              <th scope="col" className="px-4 py-2.5 text-right font-normal">
                Opened
              </th>
              <th scope="col" className="px-4 py-2.5 text-right font-normal">
                Duration
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {incidents.map((incident) => {
              const end = incident.resolvedAt ? new Date(incident.resolvedAt).getTime() : now;
              return (
                <tr key={incident._id} className="group relative hover:bg-surface-2">
                  <td className="max-w-md px-4 py-3">
                    <Link to={`/incidents/${incident._id}`} className="block after:absolute after:inset-0">
                      <span className="font-mono text-xs text-ink-3">{incidentNumber(incident.number)}</span>
                      <span className="block truncate text-sm text-ink group-hover:text-accent-strong">{incident.title}</span>
                    </Link>
                  </td>
                  <td className="px-4 py-3 font-mono text-[13px] whitespace-nowrap text-ink-2">{incident.serviceName}</td>
                  <td className="px-4 py-3">
                    <SeverityBadge severity={incident.severity} />
                  </td>
                  <td className="px-4 py-3">
                    <IncidentStatusBadge status={incident.status} />
                  </td>
                  <td className="px-4 py-3">
                    <SourceBadge source={incident.source} />
                  </td>
                  <td className="px-4 py-3 text-right text-xs whitespace-nowrap text-ink-3" title={formatDateTime(incident.createdAt)}>
                    {timeAgo(incident.createdAt)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs whitespace-nowrap text-ink-2 tabular">
                    {formatDuration(end - new Date(incident.createdAt).getTime())}
                    {!incident.resolvedAt && <span className="ml-1 text-ink-3">so far</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Pagination({
  page,
  totalPages,
  total,
  onPage,
}: {
  page: number;
  totalPages: number;
  total: number;
  onPage: (page: number) => void;
}) {
  return (
    <div className="flex items-center justify-between border-t border-line px-4 py-2.5 text-xs text-ink-3">
      <span>
        {total} incident{total === 1 ? '' : 's'}
      </span>
      <div className="flex items-center gap-2">
        <span>
          Page {page} of {totalPages}
        </span>
        <Button
          size="sm"
          variant="ghost"
          aria-label="Previous page"
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
          icon={<ChevronLeft className="size-4" />}
        />
        <Button
          size="sm"
          variant="ghost"
          aria-label="Next page"
          disabled={page >= totalPages}
          onClick={() => onPage(page + 1)}
          icon={<ChevronRight className="size-4" />}
        />
      </div>
    </div>
  );
}
