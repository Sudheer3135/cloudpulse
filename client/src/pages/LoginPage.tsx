import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { KeyRound } from 'lucide-react';
import { useAuthOptions, useLogin, useMe } from '@/queries/auth';
import { ApiError, errorMessage } from '@/lib/api';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Field';
import { AuthLayout } from './AuthLayout';

/**
 * One-click demo sign-in, for local development and reviewer demos only. In a production build it is
 * off unless the build sets VITE_DEMO_MODE=true; the condition is resolved at build time, so the demo
 * credentials below are removed from the production bundle entirely.
 */
const SHOW_DEMO_ACCOUNTS = import.meta.env.DEV || import.meta.env.VITE_DEMO_MODE === 'true';

/** Seeded, synthetic demo accounts (see server/src/scripts/seed.ts). */
const DEMO_ACCOUNTS = [
  { label: 'Admin', email: 'admin@cloudpulse.test', password: 'Admin@12345' },
  { label: 'Engineer', email: 'engineer@cloudpulse.test', password: 'Engineer@12345' },
];

export function LoginPage() {
  const { data: user } = useMe();
  const login = useLogin();
  const { data: authOptions } = useAuthOptions();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const redirectTo = (location.state as { from?: string } | null)?.from ?? '/';
  if (user) return <Navigate to={redirectTo} replace />;

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) next.email = 'Enter a valid email address';
    if (!password) next.password = 'Password is required';
    setErrors(next);
    if (Object.keys(next).length) return;

    login.mutate(
      { email: email.trim(), password },
      {
        onSuccess: () => navigate(redirectTo, { replace: true }),
        onError: (err) => setErrors(err instanceof ApiError ? err.fieldErrors : {}),
      },
    );
  }

  const formError = login.error && Object.keys(errors).length === 0 ? errorMessage(login.error) : null;

  return (
    <AuthLayout title="Sign in" subtitle="Welcome back. Sign in to your operations console.">
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {formError && (
          <p role="alert" className="rounded-lg border border-crit/40 bg-crit/10 px-3 py-2 text-sm text-crit-ink">
            {formError}
          </p>
        )}
        <Field label="Email" error={errors.email}>
          {(props) => (
            <Input
              {...props}
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
            />
          )}
        </Field>
        <Field label="Password" error={errors.password}>
          {(props) => (
            <Input
              {...props}
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          )}
        </Field>
        <Button type="submit" variant="primary" className="w-full" loading={login.isPending}>
          Sign in
        </Button>
      </form>

      {SHOW_DEMO_ACCOUNTS && (
        <div className="mt-6 rounded-lg border border-line bg-surface p-3">
          <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-ink-2">
            <KeyRound className="size-3.5" aria-hidden /> Demo accounts (seeded, synthetic)
          </p>
          <div className="flex gap-2">
            {DEMO_ACCOUNTS.map((account) => (
              <Button
                key={account.label}
                size="sm"
                className="flex-1"
                onClick={() => {
                  setEmail(account.email);
                  setPassword(account.password);
                  setErrors({});
                }}
              >
                Use {account.label}
              </Button>
            ))}
          </div>
        </div>
      )}

      {authOptions?.registration && (
        <p className="mt-6 text-center text-ink-3">
          New to CloudPulse?{' '}
          <Link to="/register" className="text-accent hover:text-accent-strong">
            Create an account
          </Link>
        </p>
      )}
    </AuthLayout>
  );
}
