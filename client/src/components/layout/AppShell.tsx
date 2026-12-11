import { Suspense, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router';
import { Activity, FlaskConical, LayoutDashboard, Loader2, LogOut, Menu, Server, Siren, X } from 'lucide-react';
import { toast } from 'sonner';
import { useLogout, useMe } from '@/queries/auth';
import { useDashboardSummary } from '@/queries/dashboard';
import { cn } from '@/lib/cn';
import { Logo } from './Logo';

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/services', label: 'Services', icon: Server },
  { to: '/incidents', label: 'Incidents', icon: Siren, badge: true },
  { to: '/simulation', label: 'Simulation', icon: FlaskConical },
  { to: '/activity', label: 'Activity', icon: Activity },
];

export function AppShell() {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[232px_1fr]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-surface-2 focus:px-3 focus:py-2"
      >
        Skip to content
      </a>

      {/* Mobile top bar */}
      <div className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-canvas/90 px-4 backdrop-blur lg:hidden">
        <Logo />
        <button
          type="button"
          className="rounded-md p-2 text-ink-2 hover:bg-surface-2"
          onClick={() => setMenuOpen(true)}
          aria-label="Open navigation"
        >
          <Menu className="size-5" />
        </button>
      </div>

      {menuOpen && <div className="fixed inset-0 z-40 bg-black/60 lg:hidden" onClick={() => setMenuOpen(false)} aria-hidden />}

      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-line bg-surface transition-transform duration-200 lg:sticky lg:top-0 lg:z-auto lg:h-dvh lg:self-start lg:w-auto lg:translate-x-0',
          menuOpen ? 'translate-x-0' : 'invisible -translate-x-full lg:visible',
        )}
        aria-label="Main navigation"
      >
        <div className="flex h-14 items-center justify-between px-4 lg:h-16">
          <Logo />
          <button
            type="button"
            className="rounded-md p-1.5 text-ink-3 hover:bg-surface-2 lg:hidden"
            onClick={() => setMenuOpen(false)}
            aria-label="Close navigation"
          >
            <X className="size-4" />
          </button>
        </div>
        <Nav onNavigate={() => setMenuOpen(false)} />
        <SimulatedNotice />
        <UserMenu />
      </aside>

      <main id="main" className="min-w-0 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <div className="mx-auto max-w-[1400px]">
          {/* Pages are lazy-loaded; keep the shell visible while a page's code downloads. */}
          <Suspense
            fallback={
              <div className="grid h-64 place-items-center" role="status">
                <Loader2 className="size-5 animate-spin text-ink-3" aria-label="Loading page" />
              </div>
            }
          >
            <Outlet />
          </Suspense>
        </div>
      </main>
    </div>
  );
}

function Nav({ onNavigate }: { onNavigate: () => void }) {
  const { data: summary } = useDashboardSummary();
  const active = summary?.incidents.active ?? 0;
  return (
    <nav className="flex-1 space-y-0.5 px-2 py-2">
      {NAV.map(({ to, label, icon: Icon, end, badge }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          onClick={onNavigate}
          className={({ isActive }) =>
            cn(
              'flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors',
              isActive ? 'bg-surface-3 text-ink' : 'text-ink-2 hover:bg-surface-2 hover:text-ink',
            )
          }
        >
          <Icon className="size-4 shrink-0" aria-hidden />
          {label}
          {badge && active > 0 && (
            <span
              className="ml-auto rounded-full bg-crit/15 px-1.5 py-px font-mono text-[11px] text-crit-ink tabular"
              aria-label={`${active} active incidents`}
            >
              {active}
            </span>
          )}
        </NavLink>
      ))}
    </nav>
  );
}

function SimulatedNotice() {
  return (
    <div className="mx-3 mb-3 rounded-lg border border-line bg-canvas/60 p-3 text-xs leading-relaxed text-ink-3">
      <span className="mb-1 flex items-center gap-1.5 font-medium text-ink-2">
        <FlaskConical className="size-3.5" aria-hidden /> Simulated environment
      </span>
      Metrics come from CloudPulse&apos;s built-in simulator, not real cloud infrastructure.
    </div>
  );
}

function UserMenu() {
  const { data: user } = useMe();
  const logout = useLogout();
  const navigate = useNavigate();
  if (!user) return null;

  const initials = user.name
    .split(/\s+/)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
  return (
    <div className="flex items-center gap-3 border-t border-line p-3">
      <span
        className="grid size-8 shrink-0 place-items-center rounded-full bg-accent-soft text-xs font-medium text-accent-strong"
        aria-hidden
      >
        {initials}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm text-ink">{user.name}</p>
        <p className="truncate text-xs text-ink-3 capitalize">{user.role}</p>
      </div>
      <button
        type="button"
        className="rounded-md p-2 text-ink-3 hover:bg-surface-2 hover:text-ink"
        aria-label="Sign out"
        title="Sign out"
        onClick={() =>
          logout.mutate(undefined, {
            onSuccess: () => {
              toast.success('Signed out');
              navigate('/login', { replace: true });
            },
          })
        }
      >
        <LogOut className="size-4" />
      </button>
    </div>
  );
}
