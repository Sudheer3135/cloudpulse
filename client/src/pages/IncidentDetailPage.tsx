import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { AlertTriangle, ArrowLeft, CheckCircle2, Eye, HeartPulse, Search, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { NEXT_STATUSES, useAddIncidentNote, useChangeIncidentStatus, useIncident } from '@/queries/incidents';
import type { Incident, IncidentStatus } from '@/lib/types';
import { ApiError, errorMessage } from '@/lib/api';
import { formatDateTime, formatDuration, formatMetric, incidentNumber, METRIC_LABELS, STATUS_LABELS } from '@/lib/format';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Dialog } from '@/components/ui/Dialog';
import { Field, Textarea } from '@/components/ui/Field';
import { EmptyState, ErrorState, PageHeader, Skeleton } from '@/components/ui/States';
import { HealthBadge, IncidentStatusBadge, SeverityBadge, SourceBadge } from '@/components/status/Badges';
import { IncidentTimeline } from './incidents/IncidentTimeline';
import { useNow } from '@/lib/useNow';

const ACTION_LABEL: Record<IncidentStatus, string> = {
  open: 'Reopen',
  acknowledged: 'Acknowledge',
  investigating: 'Start investigating',
  resolved: 'Resolve',
};
const ACTION_ICON: Record<IncidentStatus, ReactNode> = {
  open: null,
  acknowledged: <Eye className="size-4" />,
  investigating: <Search className="size-4" />,
  resolved: <CheckCircle2 className="size-4" />,
};

export function IncidentDetailPage() {
  const { id = '' } = useParams();
  const incident = useIncident(id);
  const [target, setTarget] = useState<IncidentStatus | null>(null);
  const change = useChangeIncidentStatus(id);

  if (incident.isError) {
    if (incident.error instanceof ApiError && (incident.error.status === 404 || incident.error.status === 400)) {
      return (
        <EmptyState
          icon={<ShieldCheck className="size-4" />}
          title="Incident not found"
          action={
            <ButtonLink to="/incidents" size="sm">
              Back to incidents
            </ButtonLink>
          }
        />
      );
    }
    return <ErrorState error={incident.error} onRetry={() => void incident.refetch()} />;
  }
  if (!incident.data) return <Skeleton className="h-96" />;
  const inc = incident.data;
  const next = NEXT_STATUSES[inc.status];

  // Acknowledging needs no input; the other steps open a dialog for a note.
  const act = (status: IncidentStatus) => {
    if (status !== 'acknowledged') return setTarget(status);
    change.mutate(
      { status },
      {
        onSuccess: () => toast.success(`${incidentNumber(inc.number)} acknowledged`),
        onError: (err) => toast.error(errorMessage(err)),
      },
    );
  };

  return (
    <>
      <PageHeader
        eyebrow={
          <Link to="/incidents" className="inline-flex items-center gap-1 text-xs text-ink-3 hover:text-ink">
            <ArrowLeft className="size-3.5" aria-hidden /> Incidents
          </Link>
        }
        title={
          <span>
            <span className="mr-2 font-mono text-ink-3">{incidentNumber(inc.number)}</span>
            {inc.title}
          </span>
        }
        description={
          <span className="mt-2 flex flex-wrap items-center gap-2">
            <SeverityBadge severity={inc.severity} />
            <IncidentStatusBadge status={inc.status} />
            <SourceBadge source={inc.source} />
          </span>
        }
        actions={next.map((status, index) => (
          <Button
            key={status}
            variant={index === 0 ? 'primary' : 'secondary'}
            icon={ACTION_ICON[status]}
            loading={change.isPending && change.variables?.status === status}
            onClick={() => act(status)}
          >
            {ACTION_LABEL[status]}
          </Button>
        ))}
      />

      <StillBreachingBanner incident={inc} />

      <div className="grid gap-3 lg:grid-cols-[1fr_340px]">
        <div className="space-y-3">
          {inc.description && (
            <Card title="Description">
              <p className="whitespace-pre-line text-ink-2">{inc.description}</p>
            </Card>
          )}
          {inc.status === 'resolved' && (
            <Card title="Resolution" className="border-good/30">
              <p className="text-ink">{inc.resolutionNote}</p>
              <p className="mt-2 text-xs text-ink-3">
                Resolved by {inc.resolvedBy?.name} · {inc.resolvedAt && formatDateTime(inc.resolvedAt)}
              </p>
            </Card>
          )}
          <Card title="Timeline" description="Every automated event and human action, oldest first">
            <IncidentTimeline entries={inc.timeline} />
            <AddNote incidentId={inc._id} />
          </Card>
        </div>
        <IncidentFacts incident={inc} />
      </div>

      <StatusChangeDialog incident={inc} target={target} onClose={() => setTarget(null)} />
    </>
  );
}

/** Warn before resolving while the original problem is still happening. */
function StillBreachingBanner({ incident }: { incident: Incident }) {
  const t = incident.trigger;
  if (!t || incident.status === 'resolved') return null;
  if (t.recovered) {
    return (
      <p className="mb-3 flex items-start gap-2 rounded-xl border border-good/30 bg-good/8 px-4 py-3 text-ink-2">
        <HeartPulse className="mt-0.5 size-4 shrink-0 text-good" aria-hidden />
        {METRIC_LABELS[t.metric]} is back within thresholds. Resolve the incident once the cause is understood.
      </p>
    );
  }
  return (
    <p className="mb-3 flex items-start gap-2 rounded-xl border border-warn/30 bg-warn/8 px-4 py-3 text-ink-2">
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />
      <span>
        {METRIC_LABELS[t.metric]} is still breaching (
        {t.metric === 'availability'
          ? 'service down'
          : `${formatMetric(t.metric, t.lastValue)} vs ${t.level} ${formatMetric(t.metric, t.threshold)}`}
        ). If you resolve now, the next breach will open a new incident.
      </span>
    </p>
  );
}

function AddNote({ incidentId }: { incidentId: string }) {
  const [message, setMessage] = useState('');
  const addNote = useAddIncidentNote(incidentId);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (message.trim().length < 2) return;
    addNote.mutate(message.trim(), {
      onSuccess: () => setMessage(''),
      onError: (err) => toast.error(errorMessage(err)),
    });
  }

  return (
    <form onSubmit={onSubmit} className="mt-5 flex flex-col gap-2 border-t border-line pt-4 sm:flex-row sm:items-start">
      <label htmlFor="incident-note" className="sr-only">
        Add a note
      </label>
      <Textarea
        id="incident-note"
        rows={2}
        maxLength={1000}
        placeholder="Add an investigation note…"
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        className="min-h-10 flex-1"
      />
      <Button type="submit" loading={addNote.isPending} disabled={message.trim().length < 2}>
        Add note
      </Button>
    </form>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-2 text-sm">
      <dt className="text-ink-3">{label}</dt>
      <dd className="text-right text-ink">{children}</dd>
    </div>
  );
}

function IncidentFacts({ incident }: { incident: Incident }) {
  const t = incident.trigger;
  const svc = incident.serviceDetails;
  const now = useNow();
  const end = incident.resolvedAt ? new Date(incident.resolvedAt).getTime() : now;
  const opened = new Date(incident.createdAt).getTime();

  return (
    <div className="space-y-3">
      <Card title="Service">
        {svc ? (
          <Link
            to={`/services/${svc._id}`}
            className="-mx-2 flex items-center justify-between gap-2 rounded-md px-2 py-1.5 hover:bg-surface-2"
          >
            <span className="font-mono text-ink">{svc.name}</span>
            <HealthBadge status={svc.status} />
          </Link>
        ) : (
          <p className="text-ink-2">
            <span className="font-mono">{incident.serviceName}</span> <span className="text-xs text-ink-3">(deleted)</span>
          </p>
        )}
      </Card>

      {t && (
        <Card title="Trigger">
          <dl className="divide-y divide-line">
            <Fact label="Metric">{METRIC_LABELS[t.metric]}</Fact>
            {t.metric !== 'availability' && (
              <>
                <Fact label="Threshold">
                  {t.level} · {formatMetric(t.metric, t.threshold)}
                </Fact>
                <Fact label="Value at open">
                  <span className="font-mono">{formatMetric(t.metric, t.value)}</span>
                </Fact>
                <Fact label="Latest breach">
                  <span className="font-mono">{formatMetric(t.metric, t.lastValue)}</span>
                </Fact>
              </>
            )}
            <Fact label="Breaching samples">
              <span className="font-mono">{t.breachCount}</span>
            </Fact>
            <Fact label="Metric now">
              {t.recovered ? <span className="text-good">Recovered</span> : <span className="text-warn">Breaching</span>}
            </Fact>
          </dl>
        </Card>
      )}

      <Card title="Lifecycle">
        <dl className="divide-y divide-line">
          <Fact label="Opened">{formatDateTime(incident.createdAt)}</Fact>
          <Fact label="Opened by">{incident.createdBy.name}</Fact>
          {incident.acknowledgedAt && (
            <Fact label="Acknowledged">
              {incident.acknowledgedBy?.name}
              <span className="block text-xs text-ink-3">after {formatDuration(new Date(incident.acknowledgedAt).getTime() - opened)}</span>
            </Fact>
          )}
          {incident.resolvedAt && <Fact label="Resolved">{formatDateTime(incident.resolvedAt)}</Fact>}
          <Fact label={incident.resolvedAt ? 'Time to resolve' : 'Open for'}>
            <span className="font-mono">{formatDuration(end - opened)}</span>
          </Fact>
        </dl>
      </Card>
    </div>
  );
}

function StatusChangeDialog({ incident, target, onClose }: { incident: Incident; target: IncidentStatus | null; onClose: () => void }) {
  return (
    <Dialog
      open={target !== null}
      onClose={onClose}
      size="sm"
      title={target ? `${ACTION_LABEL[target]} ${incidentNumber(incident.number)}` : ''}
      description={target ? `${STATUS_LABELS[incident.status]} → ${STATUS_LABELS[target]}` : undefined}
    >
      {target && <StatusChangeForm incident={incident} target={target} onClose={onClose} />}
    </Dialog>
  );
}

function StatusChangeForm({ incident, target, onClose }: { incident: Incident; target: IncidentStatus; onClose: () => void }) {
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const change = useChangeIncidentStatus(incident._id);
  const required = target === 'resolved';

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (required && note.trim().length < 5) {
      setError('Describe the fix or root cause (at least 5 characters)');
      return;
    }
    change.mutate(
      { status: target, note: note.trim() || undefined },
      {
        onSuccess: () => {
          toast.success(`${incidentNumber(incident.number)} ${STATUS_LABELS[target].toLowerCase()}`);
          onClose();
        },
        onError: (err) => setError(errorMessage(err)),
      },
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <Field
        label={required ? 'Resolution note' : 'Note (optional)'}
        error={error ?? undefined}
        hint={required ? 'What fixed it, and what was the root cause?' : 'Shown on the timeline.'}
      >
        {(p) => (
          <Textarea
            {...p}
            autoFocus
            rows={4}
            maxLength={2000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={required ? 'Rolled back release 2.4.1; connection pool limit restored.' : 'What are you checking?'}
          />
        )}
      </Field>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose} disabled={change.isPending}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" loading={change.isPending}>
          {ACTION_LABEL[target]}
        </Button>
      </div>
    </form>
  );
}
