import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowLeft, ExternalLink, FlaskConical, Pencil, ShieldCheck, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useDeleteService, useService, useServiceMetrics } from '@/queries/services';
import { useMe } from '@/queries/auth';
import type { MetricKey, MetricRange, ServiceDetail } from '@/lib/types';
import { ApiError, errorMessage } from '@/lib/api';
import { formatMetric, incidentNumber, METRIC_LABELS, timeAgo } from '@/lib/format';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState, ErrorState, PageHeader, Segmented, Skeleton } from '@/components/ui/States';
import { EnvironmentTag, HealthBadge, IncidentStatusBadge, SeverityBadge } from '@/components/status/Badges';
import { ThresholdMeter } from '@/components/status/ThresholdMeter';
import { MetricChart } from '@/components/charts/MetricChart';
import { ServiceFormDialog } from './services/ServiceFormDialog';

const RANGES = [
  { value: '1h', label: '1h' },
  { value: '6h', label: '6h' },
  { value: '24h', label: '24h' },
] as const;

export function ServiceDetailPage() {
  const { id = '' } = useParams();
  const service = useService(id);
  const [range, setRange] = useState<MetricRange>('1h');
  const metrics = useServiceMetrics(id, range);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);

  if (service.isError) {
    if (service.error instanceof ApiError && (service.error.status === 404 || service.error.status === 400)) {
      return (
        <EmptyState
          icon={<ShieldCheck className="size-4" />}
          title="Service not found"
          description="It may have been deleted."
          action={
            <ButtonLink to="/services" size="sm">
              Back to services
            </ButtonLink>
          }
        />
      );
    }
    return <ErrorState error={service.error} onRetry={() => void service.refetch()} />;
  }
  if (!service.data) return <Skeleton className="h-96" />;
  const s = service.data;

  return (
    <>
      <PageHeader
        eyebrow={
          <Link to="/services" className="inline-flex items-center gap-1 text-xs text-ink-3 hover:text-ink">
            <ArrowLeft className="size-3.5" aria-hidden /> Services
          </Link>
        }
        title={
          <span className="flex flex-wrap items-center gap-3">
            <span className="font-mono">{s.name}</span>
            <HealthBadge status={s.status} />
          </span>
        }
        description={
          <span className="flex flex-wrap items-center gap-2">
            <EnvironmentTag environment={s.environment} /> Team {s.team}
            {s.url && (
              <a href={s.url} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 hover:text-ink">
                · {s.url.replace(/^https?:\/\//, '')} <ExternalLink className="size-3" aria-hidden />
              </a>
            )}
          </span>
        }
        actions={
          <>
            <ButtonLink to={`/simulation?service=${s._id}`} icon={<FlaskConical className="size-4" />}>
              Simulate
            </ButtonLink>
            <Button icon={<Pencil className="size-4" />} onClick={() => setEditing(true)}>
              Edit
            </Button>
            <DeleteButton onClick={() => setDeleting(true)} />
          </>
        }
      />
      {s.description && <p className="-mt-3 mb-6 max-w-2xl text-ink-2">{s.description}</p>}

      <CurrentMetrics service={s} />

      <div className="mt-3 grid gap-3 xl:grid-cols-[2fr_1fr]">
        <Card
          title="Metric history"
          description="Simulated samples, averaged per time bucket"
          action={<Segmented label="Time range" value={range} options={RANGES} onChange={setRange} />}
        >
          <div className="space-y-6">
            {(['cpu', 'memory', 'responseTimeMs'] as const).map((metric) => (
              <div key={metric}>
                <h3 className="mb-1 text-xs font-medium text-ink-2">{METRIC_LABELS[metric]}</h3>
                <MetricChart
                  metric={metric}
                  data={metrics.data}
                  loading={metrics.isPending}
                  thresholds={s.thresholds[metric]}
                  height={170}
                />
              </div>
            ))}
          </div>
        </Card>

        <div className="space-y-3">
          <ActiveIncidents service={s} />
          <ThresholdTable service={s} onEdit={() => setEditing(true)} />
        </div>
      </div>

      <ServiceFormDialog open={editing} onClose={() => setEditing(false)} service={s} />
      <DeleteServiceDialog open={deleting} onClose={() => setDeleting(false)} service={s} />
    </>
  );
}

function DeleteButton({ onClick }: { onClick: () => void }) {
  const { data: user } = useMe();
  if (user?.role !== 'admin') return null; // the API enforces this too (403)
  return (
    <Button variant="ghost" icon={<Trash2 className="size-4" />} onClick={onClick} className="hover:text-crit-ink">
      Delete
    </Button>
  );
}

function DeleteServiceDialog({ open, onClose, service }: { open: boolean; onClose: () => void; service: ServiceDetail }) {
  const remove = useDeleteService();
  const navigate = useNavigate();
  return (
    <ConfirmDialog
      open={open}
      onClose={() => {
        remove.reset();
        onClose();
      }}
      title={`Delete ${service.name}?`}
      confirmLabel="Delete service"
      loading={remove.isPending}
      error={remove.error ? errorMessage(remove.error) : null}
      message={
        <>This removes the service and its metric history. Resolved incidents stay in the incident history. This cannot be undone.</>
      }
      onConfirm={() =>
        remove.mutate(service._id, {
          onSuccess: () => {
            toast.success(`Deleted ${service.name}`);
            navigate('/services', { replace: true });
          },
        })
      }
    />
  );
}

const CURRENT: { metric: MetricKey; max: number }[] = [
  { metric: 'cpu', max: 100 },
  { metric: 'memory', max: 100 },
  { metric: 'responseTimeMs', max: 0 },
  { metric: 'availability', max: 1 },
];

function CurrentMetrics({ service }: { service: ServiceDetail }) {
  const m = service.latestMetrics;
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {CURRENT.map(({ metric, max }) => {
        const breach = service.breaches.find((b) => b.metric === metric);
        const value = m ? (metric === 'availability' ? (m.available ? 1 : 0) : m[metric]) : null;
        const thresholds = metric === 'availability' ? null : service.thresholds[metric];
        return (
          <div
            key={metric}
            className={`rounded-xl border bg-surface p-4 ${breach ? (breach.level === 'critical' ? 'border-crit/45' : 'border-warn/40') : 'border-line'}`}
          >
            <div className="flex items-center justify-between text-xs text-ink-3">
              {METRIC_LABELS[metric]}
              {breach && <span className={breach.level === 'critical' ? 'text-crit-ink' : 'text-warn'}>{breach.level}</span>}
            </div>
            <div className="mt-2 font-mono text-2xl font-medium tabular">{formatMetric(metric, value)}</div>
            <div className="mt-3">
              {thresholds ? (
                <>
                  <ThresholdMeter
                    value={value}
                    thresholds={thresholds}
                    max={max || thresholds.critical * 1.5}
                    label={`${METRIC_LABELS[metric]} against thresholds`}
                  />
                  <p className="mt-2 text-[11px] text-ink-3">
                    warn {formatMetric(metric, thresholds.warning)} · crit {formatMetric(metric, thresholds.critical)}
                  </p>
                </>
              ) : (
                <p className="text-[11px] text-ink-3">{m ? `Last checked ${timeAgo(m.recordedAt)}` : 'No samples yet'}</p>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function ActiveIncidents({ service }: { service: ServiceDetail }) {
  return (
    <Card
      title="Active incidents"
      flush
      action={
        <Link to={`/incidents?serviceId=${service._id}&status=`} className="text-xs text-ink-3 hover:text-ink">
          History
        </Link>
      }
    >
      {service.activeIncidents.length === 0 ? (
        <p className="flex items-center gap-2 px-5 pb-5 text-ink-2">
          <ShieldCheck className="size-4 text-good" aria-hidden /> No active incidents.
        </p>
      ) : (
        <ul className="divide-y divide-line border-t border-line">
          {service.activeIncidents.map((incident) => (
            <li key={incident._id}>
              <Link to={`/incidents/${incident._id}`} className="block px-5 py-3 hover:bg-surface-2">
                <span className="font-mono text-xs text-ink-3">{incidentNumber(incident.number)}</span>
                <span className="mt-0.5 block text-sm text-ink">{incident.title}</span>
                <span className="mt-2 flex flex-wrap gap-2">
                  <SeverityBadge severity={incident.severity} />
                  <IncidentStatusBadge status={incident.status} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function ThresholdTable({ service, onEdit }: { service: ServiceDetail; onEdit: () => void }) {
  return (
    <Card
      title="Thresholds"
      action={
        <button type="button" onClick={onEdit} className="text-xs text-ink-3 hover:text-ink">
          Configure
        </button>
      }
    >
      <table className="w-full text-sm">
        <thead className="text-xs text-ink-3">
          <tr>
            <th scope="col" className="pb-2 text-left font-normal">
              Metric
            </th>
            <th scope="col" className="pb-2 text-right font-normal">
              Warning
            </th>
            <th scope="col" className="pb-2 text-right font-normal">
              Critical
            </th>
          </tr>
        </thead>
        <tbody className="font-mono text-[13px] tabular">
          {(['cpu', 'memory', 'responseTimeMs'] as const).map((metric) => (
            <tr key={metric} className="border-t border-line">
              <td className="py-2 font-sans text-ink-2">{METRIC_LABELS[metric]}</td>
              <td className="py-2 text-right">{formatMetric(metric, service.thresholds[metric].warning)}</td>
              <td className="py-2 text-right">{formatMetric(metric, service.thresholds[metric].critical)}</td>
            </tr>
          ))}
          <tr className="border-t border-line">
            <td className="py-2 font-sans text-ink-2">Availability</td>
            <td className="py-2 text-right text-ink-3">—</td>
            <td className="py-2 text-right">down</td>
          </tr>
        </tbody>
      </table>
    </Card>
  );
}
