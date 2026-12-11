import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { useCreateService, useUpdateService, type ServiceInput } from '@/queries/services';
import type { Environment, Service, Thresholds } from '@/lib/types';
import { ApiError, errorMessage } from '@/lib/api';
import { Dialog } from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select, Textarea } from '@/components/ui/Field';

const DEFAULT_THRESHOLDS: Thresholds = {
  cpu: { warning: 70, critical: 90 },
  memory: { warning: 75, critical: 90 },
  responseTimeMs: { warning: 500, critical: 1500 },
};

const THRESHOLD_ROWS = [
  { key: 'cpu', label: 'CPU', unit: '%', max: 100 },
  { key: 'memory', label: 'Memory', unit: '%', max: 100 },
  { key: 'responseTimeMs', label: 'Response time', unit: 'ms', max: 60000 },
] as const;

type FormState = Omit<ServiceInput, 'thresholds'> & { thresholds: Record<keyof Thresholds, { warning: string; critical: string }> };

function toFormState(service?: Service): FormState {
  const t = service?.thresholds ?? DEFAULT_THRESHOLDS;
  const pair = (p: { warning: number; critical: number }) => ({ warning: String(p.warning), critical: String(p.critical) });
  return {
    name: service?.name ?? '',
    description: service?.description ?? '',
    environment: service?.environment ?? 'production',
    team: service?.team ?? '',
    url: service?.url ?? '',
    thresholds: { cpu: pair(t.cpu), memory: pair(t.memory), responseTimeMs: pair(t.responseTimeMs) },
  };
}

/** Mirrors the server rules for instant feedback; the server re-validates everything. */
export function validateServiceForm(form: FormState): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!/^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/.test(form.name.trim().toLowerCase())) {
    errors.name = 'Use 3-50 lowercase letters, numbers and hyphens, e.g. payments-api';
  }
  if (form.team.trim().length < 2) errors.team = 'Team must be at least 2 characters';
  if (form.url.trim() && !/^https?:\/\/\S+\.\S+/.test(form.url.trim())) errors.url = 'Enter a valid http(s) URL';
  for (const row of THRESHOLD_ROWS) {
    const warning = Number(form.thresholds[row.key].warning);
    const critical = Number(form.thresholds[row.key].critical);
    const base = `thresholds.${row.key}`;
    if (!(warning > 0 && warning <= row.max)) errors[`${base}.warning`] = `Between 1 and ${row.max}`;
    if (!(critical > 0 && critical <= row.max)) errors[`${base}.critical`] = `Between 1 and ${row.max}`;
    else if (critical <= warning) errors[`${base}.critical`] = 'Must be above warning';
  }
  return errors;
}

interface ServiceFormDialogProps {
  open: boolean;
  onClose: () => void;
  service?: Service;
  onSaved?: (service: Service) => void;
}

export function ServiceFormDialog({ open, onClose, service, onSaved }: ServiceFormDialogProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title={service ? `Edit ${service.name}` : 'Register a service'}
      description={
        service ? 'Changing thresholds re-evaluates the service immediately.' : 'Monitoring starts right away with simulated metrics.'
      }
    >
      {/* Mounted only while open, so the form starts fresh every time. */}
      <ServiceForm service={service} onClose={onClose} onSaved={onSaved} />
    </Dialog>
  );
}

function ServiceForm({ service, onClose, onSaved }: Omit<ServiceFormDialogProps, 'open'>) {
  const [form, setForm] = useState<FormState>(() => toFormState(service));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const create = useCreateService();
  const update = useUpdateService(service?._id ?? '');
  const pending = create.isPending || update.isPending;
  const mutationError = create.error ?? update.error;

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));
  const setThreshold = (key: keyof Thresholds, level: 'warning' | 'critical', value: string) =>
    setForm((f) => ({ ...f, thresholds: { ...f.thresholds, [key]: { ...f.thresholds[key], [level]: value } } }));

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const next = validateServiceForm(form);
    setErrors(next);
    if (Object.keys(next).length) return;

    const payload: ServiceInput = {
      name: form.name.trim().toLowerCase(),
      description: form.description.trim(),
      environment: form.environment,
      team: form.team.trim(),
      url: form.url.trim(),
      thresholds: Object.fromEntries(
        THRESHOLD_ROWS.map(({ key }) => [
          key,
          { warning: Number(form.thresholds[key].warning), critical: Number(form.thresholds[key].critical) },
        ]),
      ) as unknown as Thresholds,
    };
    const onError = (err: Error) => setErrors(err instanceof ApiError ? err.fieldErrors : {});

    if (service) {
      update.mutate(payload, {
        onSuccess: ({ data, meta }) => {
          const opened = meta.incidents?.filter((i) => i.action === 'created') ?? [];
          toast.success(meta.changed.length ? `Saved ${data.name}` : 'No changes to save', {
            description: opened.length ? `New thresholds opened ${opened.map((i) => i.number).join(', ')}` : undefined,
          });
          onSaved?.(data);
          onClose();
        },
        onError,
      });
    } else {
      create.mutate(payload, {
        onSuccess: ({ data }) => {
          toast.success(`Registered ${data.name}`, { description: 'Simulated monitoring has started.' });
          onSaved?.(data);
          onClose();
        },
        onError,
      });
    }
  }

  const generalError =
    mutationError && !(mutationError instanceof ApiError && Object.keys(mutationError.fieldErrors).length)
      ? errorMessage(mutationError)
      : null;

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      {generalError && (
        <p role="alert" className="rounded-lg border border-crit/40 bg-crit/10 px-3 py-2 text-sm text-crit-ink">
          {generalError}
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Service name" error={errors.name} hint="Lowercase identifier, e.g. payments-api">
          {(p) => (
            <Input {...p} className="font-mono" value={form.name} onChange={(e) => set('name', e.target.value)} autoFocus={!service} />
          )}
        </Field>
        <Field label="Owning team" error={errors.team}>
          {(p) => <Input {...p} value={form.team} onChange={(e) => set('team', e.target.value)} placeholder="Payments" />}
        </Field>
        <Field label="Environment" error={errors.environment}>
          {(p) => (
            <Select {...p} value={form.environment} onChange={(e) => set('environment', e.target.value as Environment)}>
              <option value="production">Production</option>
              <option value="staging">Staging</option>
              <option value="development">Development</option>
            </Select>
          )}
        </Field>
        <Field label="URL (optional)" error={errors.url}>
          {(p) => (
            <Input
              {...p}
              type="url"
              value={form.url}
              onChange={(e) => set('url', e.target.value)}
              placeholder="https://payments.example.com"
            />
          )}
        </Field>
        <Field label="Description (optional)" error={errors.description} className="sm:col-span-2">
          {(p) => (
            <Textarea {...p} rows={2} maxLength={500} value={form.description} onChange={(e) => set('description', e.target.value)} />
          )}
        </Field>
      </div>

      <fieldset className="rounded-lg border border-line p-4">
        <legend className="px-1 text-xs font-medium text-ink-2">Monitoring thresholds</legend>
        <p className="mb-3 text-xs text-ink-3">
          A value at or above warning marks the service as warning; at or above critical marks it critical and opens a critical incident.
        </p>
        <div className="space-y-3">
          {THRESHOLD_ROWS.map((row) => (
            <div key={row.key} className="grid grid-cols-[1fr_1fr] items-start gap-3 sm:grid-cols-[120px_1fr_1fr]">
              <span className="col-span-2 pt-2 text-sm text-ink sm:col-span-1">{row.label}</span>
              {(['warning', 'critical'] as const).map((level) => (
                <Field
                  key={level}
                  label={`${level === 'warning' ? 'Warning' : 'Critical'} (${row.unit})`}
                  error={errors[`thresholds.${row.key}.${level}`]}
                >
                  {(p) => (
                    <Input
                      {...p}
                      type="number"
                      inputMode="decimal"
                      min={1}
                      max={row.max}
                      className="font-mono"
                      value={form.thresholds[row.key][level]}
                      onChange={(e) => setThreshold(row.key, level, e.target.value)}
                    />
                  )}
                </Field>
              ))}
            </div>
          ))}
        </div>
      </fieldset>

      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="ghost" onClick={onClose} disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" loading={pending}>
          {service ? 'Save changes' : 'Register service'}
        </Button>
      </div>
    </form>
  );
}
