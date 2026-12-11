import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { useCreateIncident } from '@/queries/incidents';
import { useServices } from '@/queries/services';
import type { IncidentSeverity } from '@/lib/types';
import { ApiError, errorMessage } from '@/lib/api';
import { incidentNumber } from '@/lib/format';
import { Dialog } from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select, Textarea } from '@/components/ui/Field';

export function CreateIncidentDialog({
  open,
  onClose,
  defaultServiceId,
}: {
  open: boolean;
  onClose: () => void;
  defaultServiceId?: string;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Report an incident"
      description="For problems monitoring cannot see, such as customer reports."
    >
      <CreateIncidentForm onClose={onClose} defaultServiceId={defaultServiceId} />
    </Dialog>
  );
}

function CreateIncidentForm({ onClose, defaultServiceId }: { onClose: () => void; defaultServiceId?: string }) {
  const services = useServices();
  const create = useCreateIncident();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    title: '',
    description: '',
    serviceId: defaultServiceId ?? '',
    severity: 'medium' as IncidentSeverity,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (form.title.trim().length < 5) next.title = 'Title must be at least 5 characters';
    if (!form.serviceId) next.serviceId = 'Choose the affected service';
    setErrors(next);
    if (Object.keys(next).length) return;

    create.mutate(
      { ...form, title: form.title.trim(), description: form.description.trim() },
      {
        onSuccess: ({ data }) => {
          toast.success(`${incidentNumber(data.number)} reported`);
          onClose();
          navigate(`/incidents/${data._id}`);
        },
        onError: (err) => setErrors(err instanceof ApiError ? err.fieldErrors : {}),
      },
    );
  }

  const generalError =
    create.error && !(create.error instanceof ApiError && Object.keys(create.error.fieldErrors).length) ? errorMessage(create.error) : null;

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {generalError && (
        <p role="alert" className="rounded-lg border border-crit/40 bg-crit/10 px-3 py-2 text-crit-ink">
          {generalError}
        </p>
      )}
      <Field label="Title" error={errors.title}>
        {(p) => (
          <Input
            {...p}
            autoFocus
            maxLength={140}
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            placeholder="Customers report failed payments"
          />
        )}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Affected service" error={errors.serviceId}>
          {(p) => (
            <Select {...p} value={form.serviceId} onChange={(e) => setForm({ ...form, serviceId: e.target.value })}>
              <option value="">Select a service…</option>
              {services.data?.map((s) => (
                <option key={s._id} value={s._id}>
                  {s.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Severity" error={errors.severity}>
          {(p) => (
            <Select {...p} value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value as IncidentSeverity })}>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </Select>
          )}
        </Field>
      </div>
      <Field label="Description (optional)" error={errors.description}>
        {(p) => (
          <Textarea
            {...p}
            rows={4}
            maxLength={2000}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            placeholder="What is happening, who is affected, since when?"
          />
        )}
      </Field>
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="ghost" onClick={onClose} disabled={create.isPending}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" loading={create.isPending}>
          Report incident
        </Button>
      </div>
    </form>
  );
}
