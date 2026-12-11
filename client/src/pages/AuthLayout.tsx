import type { ReactNode } from 'react';
import { Bell, GitBranch, LineChart } from 'lucide-react';
import { Logo } from '@/components/layout/Logo';

const POINTS = [
  { icon: LineChart, title: 'Watch every service', text: 'CPU, memory, latency and availability against thresholds you set per service.' },
  {
    icon: Bell,
    title: 'Incidents open themselves',
    text: 'Threshold breaches create one incident per problem, never a flood of duplicates.',
  },
  { icon: GitBranch, title: 'Work them to resolution', text: 'Acknowledge, investigate and resolve with a full, auditable timeline.' },
];

export function AuthLayout({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_minmax(440px,40%)]">
      <aside className="relative hidden overflow-hidden border-r border-line bg-surface lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.35]"
          style={{
            backgroundImage:
              'linear-gradient(var(--color-line) 1px, transparent 1px), linear-gradient(90deg, var(--color-line) 1px, transparent 1px)',
            backgroundSize: '48px 48px',
            maskImage: 'radial-gradient(ellipse at 30% 40%, black 20%, transparent 70%)',
          }}
          aria-hidden
        />
        <Logo className="relative" />
        <div className="relative max-w-md">
          <p className="text-[28px] leading-tight font-semibold tracking-tight text-ink">
            Know what&apos;s breaking before your customers do.
          </p>
          <ul className="mt-10 space-y-6">
            {POINTS.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-4">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-line-strong bg-surface-2 text-accent">
                  <Icon className="size-4" aria-hidden />
                </span>
                <div>
                  <p className="font-medium text-ink">{title}</p>
                  <p className="mt-0.5 text-ink-3">{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-ink-3">Cloud operations &amp; incident management · monitoring data is simulated</p>
      </aside>

      <main className="flex items-center justify-center px-5 py-12">
        <div className="w-full max-w-sm">
          <Logo className="mb-10 lg:hidden" />
          <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
          <p className="mt-1 mb-8 text-ink-3">{subtitle}</p>
          {children}
        </div>
      </main>
    </div>
  );
}
