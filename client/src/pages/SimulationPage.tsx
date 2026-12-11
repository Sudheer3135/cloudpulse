import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Cpu, FlaskConical, Gauge, HeartPulse, MemoryStick, Pause, Play, Power, Timer } from 'lucide-react';
import { toast } from 'sonner';
import {
  useApplyProfile,
  useSetSimulatorRunning,
  useSimulation,
  type ApplyResult,
  type ProfileInput,
  type SimulatedService,
} from '@/queries/simulation';
import { useMe } from '@/queries/auth';
import { errorMessage } from '@/lib/api';
import { formatMetric, METRIC_LABELS, timeAgo } from '@/lib/format';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState, ErrorState, PageHeader, Skeleton } from '@/components/ui/States';
import { HealthBadge, HealthDot } from '@/components/status/Badges';
import { MetricSlider } from './simulation/MetricSlider';

interface Preset {
  label: string;
  icon: typeof Cpu;
  apply: (service: SimulatedService) => ProfileInput;
}

/** Presets are relative to each service's own thresholds, so "CPU spike" always crosses critical. */
const PRESETS: Preset[] = [
  {
    label: 'Normal',
    icon: HeartPulse,
    apply: (s) => ({
      cpu: Math.round(s.thresholds.cpu.warning * 0.5),
      memory: Math.round(s.thresholds.memory.warning * 0.6),
      responseTimeMs: Math.round(s.thresholds.responseTimeMs.warning * 0.35),
      available: true,
    }),
  },
  { label: 'CPU spike', icon: Cpu, apply: (s) => ({ ...current(s), cpu: Math.min(100, s.thresholds.cpu.critical + 5), available: true }) },
  {
    label: 'Memory pressure',
    icon: MemoryStick,
    apply: (s) => ({
      ...current(s),
      memory: Math.round((s.thresholds.memory.warning + s.thresholds.memory.critical) / 2),
      available: true,
    }),
  },
  {
    label: 'Latency',
    icon: Timer,
    apply: (s) => ({ ...current(s), responseTimeMs: Math.round(s.thresholds.responseTimeMs.critical * 1.4), available: true }),
  },
  { label: 'Outage', icon: Power, apply: (s) => ({ ...current(s), available: false }) },
];

function current(s: SimulatedService): ProfileInput {
  const m = s.latestMetrics;
  return {
    cpu: Math.round(m?.cpu ?? s.simulation.cpu),
    memory: Math.round(m?.memory ?? s.simulation.memory),
    responseTimeMs: Math.round(m?.responseTimeMs ?? s.simulation.responseTimeMs),
    available: m?.available ?? s.simulation.available,
  };
}

export function SimulationPage() {
  const simulation = useSimulation();
  const [params, setParams] = useSearchParams();

  if (simulation.isError) return <ErrorState error={simulation.error} onRetry={() => void simulation.refetch()} />;
  const services = simulation.data?.services ?? [];
  const selectedId = params.get('service') ?? services[0]?._id;
  const selected = services.find((s) => s._id === selectedId);

  return (
    <>
      <PageHeader
        title="Monitoring simulation"
        description="Stage realistic infrastructure problems to see how CloudPulse detects, records and escalates them."
      />

      <div className="mb-4 flex items-start gap-3 rounded-xl border border-accent/30 bg-accent-soft px-4 py-3 text-ink-2">
        <FlaskConical className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
        <p>
          All metrics in CloudPulse are <strong className="font-medium text-ink">simulated</strong>. Each service has a baseline; the
          background simulator records a sample around it every few seconds. Applying values here records one sample immediately and moves
          the baseline, so the change persists until you restore normal values.
        </p>
      </div>

      <div className="grid gap-3 lg:grid-cols-[280px_1fr]">
        <div className="space-y-3">
          <SimulatorStatus state={simulation.data?.simulator} />
          <Card title="Services" flush>
            {!simulation.data ? (
              <div className="space-y-2 px-5 pb-5">
                {Array.from({ length: 6 }, (_, i) => (
                  <Skeleton key={i} className="h-9" />
                ))}
              </div>
            ) : (
              <ul className="max-h-[480px] overflow-y-auto border-t border-line py-1" aria-label="Choose a service">
                {services.map((s) => (
                  <li key={s._id}>
                    <button
                      type="button"
                      onClick={() => setParams({ service: s._id }, { replace: true })}
                      aria-current={s._id === selectedId}
                      className={cn(
                        'flex w-full items-center gap-2.5 px-5 py-2 text-left hover:bg-surface-2',
                        s._id === selectedId && 'bg-surface-3',
                      )}
                    >
                      <HealthDot status={s.status} />
                      <span className="flex-1 truncate font-mono text-[13px]">{s.name}</span>
                      <span className="text-xs text-ink-3 capitalize">{s.status}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        {selected ? (
          // key: reset the form when switching service
          <ControlPanel key={selected._id} service={selected} />
        ) : simulation.data ? (
          <Card>
            <EmptyState icon={<Gauge className="size-4" />} title="No services to simulate" description="Register a service first." />
          </Card>
        ) : (
          <Skeleton className="h-96" />
        )}
      </div>
    </>
  );
}

function SimulatorStatus({ state }: { state?: { running: boolean; intervalMs: number; lastTickAt: string | null } }) {
  const { data: user } = useMe();
  const setRunning = useSetSimulatorRunning();
  if (!state) return <Skeleton className="h-24" />;
  return (
    <Card>
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="flex items-center gap-2 text-sm font-medium">
            <span className={cn('size-2 rounded-full', state.running ? 'animate-pulse bg-good' : 'bg-unknown')} aria-hidden />
            Simulator {state.running ? 'running' : 'paused'}
          </p>
          <p className="mt-1 text-xs text-ink-3">
            Every {state.intervalMs / 1000}s · {state.lastTickAt ? `last sample ${timeAgo(state.lastTickAt)}` : 'no samples yet'}
          </p>
        </div>
        {user?.role === 'admin' && (
          <Button
            size="sm"
            loading={setRunning.isPending}
            icon={state.running ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
            onClick={() => setRunning.mutate(!state.running, { onError: (e) => toast.error(errorMessage(e)) })}
          >
            {state.running ? 'Pause' : 'Resume'}
          </Button>
        )}
      </div>
    </Card>
  );
}

function ControlPanel({ service }: { service: SimulatedService }) {
  const [profile, setProfile] = useState<ProfileInput>(() => ({
    cpu: Math.round(service.simulation.cpu),
    memory: Math.round(service.simulation.memory),
    responseTimeMs: Math.round(service.simulation.responseTimeMs),
    available: service.simulation.available,
  }));
  const [result, setResult] = useState<ApplyResult | null>(null);
  const apply = useApplyProfile();
  const t = service.thresholds;
  const set = (key: keyof ProfileInput) => (value: number | boolean) => setProfile((p) => ({ ...p, [key]: value }));

  function onApply() {
    apply.mutate(
      { serviceId: service._id, profile },
      {
        onSuccess: ({ data }) => {
          setResult(data);
          const created = data.incidents.filter((i) => i.action === 'created');
          const escalated = data.incidents.filter((i) => i.action === 'escalated');
          const status = data.evaluation.status;
          const toastFn = status === 'healthy' ? toast.success : status === 'warning' ? toast.warning : toast.error;
          toastFn(`${service.name} is ${status}`, {
            description:
              [
                created.length && `Opened ${created.map((i) => i.number).join(', ')}`,
                escalated.length && `Escalated ${escalated.map((i) => i.number).join(', ')}`,
              ]
                .filter(Boolean)
                .join(' · ') || undefined,
          });
        },
        onError: (err) => toast.error(errorMessage(err)),
      },
    );
  }

  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          <span className="font-mono">{service.name}</span>
          <HealthBadge status={service.status} />
        </span>
      }
      description={
        service.latestMetrics
          ? `Now: CPU ${formatMetric('cpu', service.latestMetrics.cpu)} · memory ${formatMetric('memory', service.latestMetrics.memory)} · ${service.latestMetrics.available ? formatMetric('responseTimeMs', service.latestMetrics.responseTimeMs) : 'down'} · ${timeAgo(service.latestMetrics.recordedAt)}`
          : 'No samples yet'
      }
      action={
        <Link to={`/services/${service._id}`} className="text-xs text-ink-3 hover:text-ink">
          Open service
        </Link>
      }
    >
      <div className="mb-6">
        <p className="mb-2 text-xs text-ink-3">Scenarios</p>
        <div className="flex flex-wrap gap-2">
          {PRESETS.map(({ label, icon: Icon, apply: build }) => (
            <Button key={label} size="sm" icon={<Icon className="size-3.5" />} onClick={() => setProfile(build(service))}>
              {label}
            </Button>
          ))}
        </div>
      </div>

      <div className="space-y-9">
        <MetricSlider
          label="CPU utilization"
          unit="%"
          min={0}
          max={100}
          step={1}
          value={profile.cpu}
          onChange={set('cpu')}
          thresholds={t.cpu}
          disabled={!profile.available}
        />
        <MetricSlider
          label="Memory utilization"
          unit="%"
          min={0}
          max={100}
          step={1}
          value={profile.memory}
          onChange={set('memory')}
          thresholds={t.memory}
          disabled={!profile.available}
        />
        <MetricSlider
          label="Response time"
          unit="ms"
          min={10}
          max={Math.max(3000, t.responseTimeMs.critical * 2)}
          step={10}
          value={profile.responseTimeMs}
          onChange={set('responseTimeMs')}
          thresholds={t.responseTimeMs}
          disabled={!profile.available}
        />
        <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-line px-4 py-3">
          <span>
            <span className="block text-sm text-ink">Service available</span>
            <span className="text-xs text-ink-3">Turn off to simulate an outage (always critical).</span>
          </span>
          <input
            type="checkbox"
            role="switch"
            className="size-5 accent-[var(--color-accent)]"
            checked={profile.available}
            onChange={(e) => set('available')(e.target.checked)}
          />
        </label>
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-end gap-3 border-t border-line pt-4">
        <span className="mr-auto text-xs text-ink-3">The background simulator keeps generating values around what you apply.</span>
        <Button variant="primary" onClick={onApply} loading={apply.isPending}>
          Apply to {service.name}
        </Button>
      </div>

      {result && <ApplyResultPanel result={result} />}
    </Card>
  );
}

function ApplyResultPanel({ result }: { result: ApplyResult }) {
  const describe: Record<ApplyResult['incidents'][number]['action'], string> = {
    created: 'opened',
    escalated: 'escalated',
    updated: 'updated (repeat breach, no duplicate)',
    recovered: 'metric recovered, awaiting resolution',
    breach_returned: 'breach returned',
  };
  return (
    <div className="mt-4 rounded-lg border border-line bg-canvas/60 p-4" aria-live="polite">
      <p className="flex items-center gap-2 text-sm">
        Evaluation result: <HealthBadge status={result.evaluation.status} />
      </p>
      {result.evaluation.breaches.length > 0 && (
        <ul className="mt-2 space-y-1 text-xs text-ink-2">
          {result.evaluation.breaches.map((b) => (
            <li key={b.metric}>
              {METRIC_LABELS[b.metric]}:{' '}
              {b.metric === 'availability'
                ? 'service down'
                : `${formatMetric(b.metric, b.value)} ≥ ${b.level} ${formatMetric(b.metric, b.threshold)}`}
            </li>
          ))}
        </ul>
      )}
      {result.incidents.length > 0 && (
        <ul className="mt-3 space-y-1 border-t border-line pt-3 text-sm">
          {result.incidents.map((i) => (
            <li key={`${i.incidentId}-${i.action}`}>
              <Link to={`/incidents/${i.incidentId}`} className="font-mono text-accent hover:text-accent-strong">
                {i.number}
              </Link>{' '}
              <span className="text-ink-2">
                {METRIC_LABELS[i.metric]} — {describe[i.action]}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
