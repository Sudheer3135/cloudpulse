import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Plus, Search, Server } from 'lucide-react';
import { useServices } from '@/queries/services';
import type { Environment, HealthStatus, Service } from '@/lib/types';
import { formatMetric, timeAgo } from '@/lib/format';
import { useDebounced } from '@/lib/useDebounced';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input, Select } from '@/components/ui/Field';
import { EmptyState, ErrorState, PageHeader, Skeleton } from '@/components/ui/States';
import { EnvironmentTag, HealthBadge } from '@/components/status/Badges';
import { ThresholdMeter } from '@/components/status/ThresholdMeter';
import { ServiceFormDialog } from './services/ServiceFormDialog';

export function ServicesPage() {
  const [params, setParams] = useSearchParams();
  const [creating, setCreating] = useState(false);
  const navigate = useNavigate();
  const [search, setSearch] = useState(params.get('search') ?? '');
  const debouncedSearch = useDebounced(search, 250);

  const status = (params.get('status') ?? '') as HealthStatus | '';
  const environment = (params.get('environment') ?? '') as Environment | '';
  const services = useServices({ status, environment, search: debouncedSearch.trim() });

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };
  const filtered = Boolean(status || environment || debouncedSearch);

  return (
    <>
      <PageHeader
        title="Services"
        description="Everything CloudPulse monitors, with live health and thresholds."
        actions={
          <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setCreating(true)}>
            Register service
          </Button>
        }
      />

      <Card flush>
        <div className="flex flex-wrap gap-2 border-b border-line p-3">
          <div className="relative min-w-48 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
            <Input
              aria-label="Search services"
              placeholder="Search by name or team"
              className="pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Select aria-label="Filter by status" className="w-auto" value={status} onChange={(e) => setParam('status', e.target.value)}>
            <option value="">All statuses</option>
            <option value="healthy">Healthy</option>
            <option value="warning">Warning</option>
            <option value="critical">Critical</option>
            <option value="unknown">No data</option>
          </Select>
          <Select
            aria-label="Filter by environment"
            className="w-auto"
            value={environment}
            onChange={(e) => setParam('environment', e.target.value)}
          >
            <option value="">All environments</option>
            <option value="production">Production</option>
            <option value="staging">Staging</option>
            <option value="development">Development</option>
          </Select>
        </div>

        {services.isError ? (
          <ErrorState error={services.error} onRetry={() => void services.refetch()} />
        ) : !services.data ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 5 }, (_, i) => (
              <Skeleton key={i} className="h-12" />
            ))}
          </div>
        ) : services.data.length === 0 ? (
          filtered ? (
            <EmptyState
              icon={<Search className="size-4" />}
              title="No services match these filters"
              action={
                <Button
                  size="sm"
                  onClick={() => {
                    setSearch('');
                    setParams({}, { replace: true });
                  }}
                >
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={<Server className="size-4" />}
              title="No services yet"
              description="Register your first service to start monitoring it."
              action={
                <Button size="sm" variant="primary" onClick={() => setCreating(true)}>
                  Register service
                </Button>
              }
            />
          )
        ) : (
          <ServiceTable services={services.data} />
        )}
      </Card>

      <ServiceFormDialog open={creating} onClose={() => setCreating(false)} onSaved={(s) => navigate(`/services/${s._id}`)} />
    </>
  );
}

function ServiceTable({ services }: { services: Service[] }) {
  return (
    <>
      {/* Phones: stacked cards */}
      <ul className="divide-y divide-line md:hidden">
        {services.map((service) => (
          <li key={service._id}>
            <Link to={`/services/${service._id}`} className="block px-4 py-3 hover:bg-surface-2">
              <span className="flex items-center justify-between gap-2">
                <span className="truncate font-mono text-[13px] text-ink">{service.name}</span>
                <HealthBadge status={service.status} />
              </span>
              <span className="mt-1 flex items-center gap-2 text-xs text-ink-3">
                <EnvironmentTag environment={service.environment} /> {service.team}
                {service.activeIncidentCount ? <span className="ml-auto text-serious">{service.activeIncidentCount} active</span> : null}
              </span>
              <span className="mt-2 grid grid-cols-3 gap-2 font-mono text-xs text-ink-2 tabular">
                <span>CPU {formatMetric('cpu', service.latestMetrics?.cpu)}</span>
                <span>Mem {formatMetric('memory', service.latestMetrics?.memory)}</span>
                <span>
                  {service.latestMetrics?.available === false
                    ? 'down'
                    : formatMetric('responseTimeMs', service.latestMetrics?.responseTimeMs)}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[860px] text-left">
          <thead className="text-xs text-ink-3">
            <tr className="border-b border-line">
              <th scope="col" className="px-4 py-2.5 font-normal">
                Service
              </th>
              <th scope="col" className="px-4 py-2.5 font-normal">
                Status
              </th>
              <th scope="col" className="w-36 px-4 py-2.5 font-normal">
                CPU
              </th>
              <th scope="col" className="w-36 px-4 py-2.5 font-normal">
                Memory
              </th>
              <th scope="col" className="px-4 py-2.5 text-right font-normal">
                Response
              </th>
              <th scope="col" className="px-4 py-2.5 text-right font-normal">
                Incidents
              </th>
              <th scope="col" className="px-4 py-2.5 text-right font-normal">
                Last sample
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {services.map((service) => {
              const m = service.latestMetrics;
              return (
                <tr key={service._id} className="group relative hover:bg-surface-2">
                  <td className="px-4 py-3">
                    {/* The link covers the whole row (after:inset-0) while keeping a real, focusable anchor. */}
                    <Link
                      to={`/services/${service._id}`}
                      className="font-mono text-[13px] text-ink after:absolute after:inset-0 group-hover:text-accent-strong"
                    >
                      {service.name}
                    </Link>
                    <div className="mt-0.5 flex items-center gap-2 text-xs text-ink-3">
                      <EnvironmentTag environment={service.environment} />
                      {service.team}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <HealthBadge status={service.status} />
                  </td>
                  <td className="px-4 py-3">
                    <MeterCell value={m?.cpu} metric="cpu" service={service} />
                  </td>
                  <td className="px-4 py-3">
                    <MeterCell value={m?.memory} metric="memory" service={service} />
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-[13px] tabular">
                    {m ? m.available ? formatMetric('responseTimeMs', m.responseTimeMs) : <span className="text-crit-ink">down</span> : '—'}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-[13px] tabular">
                    {service.activeIncidentCount ? (
                      <span className="text-serious">{service.activeIncidentCount} active</span>
                    ) : (
                      <span className="text-ink-3">0</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right text-xs text-ink-3">{m ? timeAgo(m.recordedAt) : 'never'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

function MeterCell({ value, metric, service }: { value?: number; metric: 'cpu' | 'memory'; service: Service }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="w-9 text-right font-mono text-[13px] tabular">{formatMetric(metric, value)}</span>
      <ThresholdMeter value={value} thresholds={service.thresholds[metric]} max={100} label={`${metric} of ${service.name}`} />
    </div>
  );
}
