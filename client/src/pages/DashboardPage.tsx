import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { AlertTriangle, ArrowUpRight, CheckCircle2, Server, ShieldCheck, Siren, XOctagon } from 'lucide-react';
import { useDashboardSummary, useFleetTrends } from '@/queries/dashboard';
import { useServices } from '@/queries/services';
import type { MetricRange } from '@/lib/types';
import { formatMetric, METRIC_LABELS, timeAgo } from '@/lib/format';
import { Card } from '@/components/ui/Card';
import { ErrorState, PageHeader, Segmented, Skeleton } from '@/components/ui/States';
import { MetricChart } from '@/components/charts/MetricChart';
import { HealthDistribution } from '@/components/charts/HealthDistribution';
import { HealthBadge, HealthDot } from '@/components/status/Badges';
import { RecentIncidents } from './dashboard/RecentIncidents';
import { ActivityFeed } from './activity/ActivityFeed';

const RANGES = [
  { value: '1h', label: '1h' },
  { value: '6h', label: '6h' },
  { value: '24h', label: '24h' },
] as const;

export function DashboardPage() {
  const [range, setRange] = useState<MetricRange>('1h');
  const summary = useDashboardSummary();
  const trends = useFleetTrends(range);

  if (summary.isError) return <ErrorState error={summary.error} onRetry={() => void summary.refetch()} />;
  const data = summary.data;

  return (
    <>
      <PageHeader
        title="Operations overview"
        description={data ? `Live view of ${data.services.total} services · refreshes automatically` : 'Loading live view…'}
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatTile label="Services" value={data?.services.total} icon={<Server className="size-4 text-ink-3" />} to="/services" />
        <StatTile
          label="Healthy"
          value={data?.services.healthy}
          icon={<CheckCircle2 className="size-4 text-good" />}
          to="/services?status=healthy"
        />
        <StatTile
          label="Warning"
          value={data?.services.warning}
          icon={<AlertTriangle className="size-4 text-warn" />}
          to="/services?status=warning"
        />
        <StatTile
          label="Critical"
          value={data?.services.critical}
          icon={<XOctagon className="size-4 text-crit-ink" />}
          to="/services?status=critical"
          emphasis={!!data?.services.critical}
        />
        <StatTile
          label="Active incidents"
          value={data?.incidents.active}
          icon={<Siren className="size-4 text-serious" />}
          to="/incidents?status=active"
          detail={data && `${data.incidents.open} open · ${data.incidents.acknowledged + data.incidents.investigating} in progress`}
        />
        <StatTile
          label="Resolved"
          value={data?.incidents.resolved}
          icon={<ShieldCheck className="size-4 text-good" />}
          to="/incidents?status=resolved"
          detail={
            data &&
            (data.incidents.mttrMinutes !== null
              ? `MTTR ${data.incidents.mttrMinutes} min (${data.incidents.mttrWindowDays}d)`
              : 'No resolutions yet')
          }
        />
      </div>

      <div className="mt-3 flex items-center justify-between gap-3 pt-5 pb-3">
        <h2 className="text-sm font-medium text-ink-2">Fleet metrics</h2>
        <Segmented label="Time range" value={range} options={RANGES} onChange={setRange} />
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Card title="CPU utilization" description="Across all services">
          <MetricChart metric="cpu" data={trends.data} loading={trends.isPending} />
        </Card>
        <Card title="Memory utilization" description="Across all services">
          <MetricChart metric="memory" data={trends.data} loading={trends.isPending} />
        </Card>
        <Card title="Response time" description="Across all services">
          <MetricChart metric="responseTimeMs" data={trends.data} loading={trends.isPending} />
        </Card>
        <Card title="Service health" description="Current status of every service">
          {data ? <HealthDistribution counts={data.services} total={data.services.total} /> : <Skeleton className="h-24" />}
          <AtRiskServices />
        </Card>
      </div>

      <div className="mt-3 grid gap-3 xl:grid-cols-[3fr_2fr]">
        <Card title="Recent incidents" flush action={<SeeAll to="/incidents" />}>
          <RecentIncidents incidents={data?.recentIncidents} />
        </Card>
        <Card title="Recent activity" action={<SeeAll to="/activity" />}>
          {data ? <ActivityFeed items={data.recentActivity} compact /> : <Skeleton className="h-40" />}
        </Card>
      </div>
    </>
  );
}

function StatTile({
  label,
  value,
  icon,
  to,
  detail,
  emphasis,
}: {
  label: string;
  value?: number;
  icon: ReactNode;
  to: string;
  detail?: ReactNode;
  emphasis?: boolean;
}) {
  return (
    <Link
      to={to}
      className={`group rounded-xl border bg-surface p-4 transition-colors hover:border-line-strong hover:bg-surface-2 ${emphasis ? 'border-crit/40' : 'border-line'}`}
    >
      <div className="flex items-center justify-between text-xs text-ink-3">
        {label}
        {icon}
      </div>
      <div className="mt-3 font-mono text-[28px] leading-none font-medium text-ink tabular">
        {value ?? <Skeleton className="h-7 w-10" />}
      </div>
      <div className="mt-2 h-4 truncate text-xs text-ink-3">{detail}</div>
    </Link>
  );
}

function SeeAll({ to }: { to: string }) {
  return (
    <Link to={to} className="inline-flex items-center gap-0.5 text-xs text-ink-3 hover:text-ink">
      View all <ArrowUpRight className="size-3.5" aria-hidden />
    </Link>
  );
}

/** Services that need attention, with the reason (which threshold is breached). */
function AtRiskServices() {
  const { data } = useServices();
  const atRisk = (data ?? [])
    .filter((s) => s.status === 'critical' || s.status === 'warning')
    .sort((a, b) => (a.status === b.status ? a.name.localeCompare(b.name) : a.status === 'critical' ? -1 : 1));

  return (
    <div className="mt-5 border-t border-line pt-4">
      <p className="mb-2 text-xs text-ink-3">Needs attention</p>
      {atRisk.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-ink-2">
          <CheckCircle2 className="size-4 text-good" aria-hidden /> All services are within their thresholds.
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {atRisk.map((service) => (
            <li key={service._id}>
              <Link to={`/services/${service._id}`} className="-mx-2 flex items-center gap-3 rounded-md px-2 py-2 hover:bg-surface-2">
                <HealthDot status={service.status} />
                <span className="min-w-0 flex-1 truncate font-mono text-[13px] text-ink">{service.name}</span>
                <span className="hidden truncate text-xs text-ink-3 sm:inline">
                  {service.breaches.map((b) => `${METRIC_LABELS[b.metric]} ${formatMetric(b.metric, b.value)}`).join(' · ')}
                </span>
                <HealthBadge status={service.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {data && data.length > 0 && (
        <p className="mt-2 text-[11px] text-ink-3">Last sample {timeAgo(maxDate(data.map((s) => s.latestMetrics?.recordedAt)))}</p>
      )}
    </div>
  );
}

function maxDate(values: (string | undefined)[]): string {
  return values.filter(Boolean).sort().at(-1) ?? new Date().toISOString();
}
