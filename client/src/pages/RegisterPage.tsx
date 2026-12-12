import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { useAuthOptions, useMe, useRegister } from '@/queries/auth';
import { ApiError, errorMessage } from '@/lib/api';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Field';
import { AuthLayout } from './AuthLayout';

/** Same rules as the server; checked here only for faster feedback. The server is the authority. */
export function validateRegistration(form: { name: string; email: string; password: string }) {
  const errors: Record<string, string> = {};
  if (form.name.trim().length < 2) errors.name = 'Name must be at least 2 characters';
  if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) errors.email = 'Enter a valid email address';
  if (form.password.length < 8) errors.password = 'Password must be at least 8 characters';
  else if (form.password.length > 72) errors.password = 'Password must be at most 72 characters';
  else if (!/[a-zA-Z]/.test(form.password) || !/\d/.test(form.password)) errors.password = 'Password must contain a letter and a number';
  return errors;
}

export function RegisterPage() {
  const { data: user } = useMe();
  const register = useRegister();
  const { data: authOptions } = useAuthOptions();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});

  if (user) return <Navigate to="/" replace />;

  if (authOptions && !authOptions.registration) {
    return (
      <AuthLayout title="Accounts are invite-only" subtitle="Self-registration is turned off for this CloudPulse workspace.">
        <p className="text-ink-2">Ask an administrator to create an account for you.</p>
        <p className="mt-6 text-center text-ink-3">
          Already have an account?{' '}
          <Link to="/login" className="text-accent hover:text-accent-strong">
            Sign in
          </Link>
        </p>
      </AuthLayout>
    );
  }

  const update = (key: keyof typeof form) => (e: ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: e.target.value });

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const next = validateRegistration(form);
    setErrors(next);
    if (Object.keys(next).length) return;
    register.mutate(
      { ...form, name: form.name.trim(), email: form.email.trim() },
      {
        onSuccess: () => {
          toast.success('Account created. Welcome to CloudPulse!');
          navigate('/', { replace: true });
        },
        onError: (err) => setErrors(err instanceof ApiError ? err.fieldErrors : {}),
      },
    );
  }

  const formError = register.error && Object.keys(errors).length === 0 ? errorMessage(register.error) : null;

  return (
    <AuthLayout title="Create your account" subtitle="New accounts join as engineers.">
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {formError && (
          <p role="alert" className="rounded-lg border border-crit/40 bg-crit/10 px-3 py-2 text-sm text-crit-ink">
            {formError}
          </p>
        )}
        <Field label="Full name" error={errors.name}>
          {(props) => <Input {...props} autoComplete="name" value={form.name} onChange={update('name')} />}
        </Field>
        <Field label="Work email" error={errors.email}>
          {(props) => <Input {...props} type="email" autoComplete="email" value={form.email} onChange={update('email')} />}
        </Field>
        <Field label="Password" error={errors.password} hint="At least 8 characters, with a letter and a number.">
          {(props) => <Input {...props} type="password" autoComplete="new-password" value={form.password} onChange={update('password')} />}
        </Field>
        <Button type="submit" variant="primary" className="w-full" loading={register.isPending}>
          Create account
        </Button>
      </form>
      <p className="mt-6 text-center text-ink-3">
        Already have an account?{' '}
        <Link to="/login" className="text-accent hover:text-accent-strong">
          Sign in
        </Link>
      </p>
    </AuthLayout>
  );
}
