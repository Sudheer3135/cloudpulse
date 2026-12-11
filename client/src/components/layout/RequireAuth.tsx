import { Navigate, Outlet, useLocation } from 'react-router';
import { Loader2 } from 'lucide-react';
import { useMe } from '@/queries/auth';
import { ErrorState } from '@/components/ui/States';

/** Route guard: renders the app only for a signed-in user, otherwise redirects to /login. */
export function RequireAuth() {
  const { data: user, isPending, isError, error, refetch } = useMe();
  const location = useLocation();

  if (isPending) {
    return (
      <div className="grid min-h-dvh place-items-center" role="status">
        <Loader2 className="size-5 animate-spin text-ink-3" aria-label="Loading" />
      </div>
    );
  }
  if (isError) return <ErrorState error={error} onRetry={() => void refetch()} className="min-h-dvh justify-center" />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}
