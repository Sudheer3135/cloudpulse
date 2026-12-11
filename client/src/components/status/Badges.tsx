import { AlertTriangle, CheckCircle2, CircleDashed, CircleDot, Eye, Search, ShieldCheck, XOctagon, Bot, User } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { Environment, HealthStatus, IncidentSeverity, IncidentStatus } from '@/lib/types';
import { SEVERITY_LABELS, STATUS_LABELS } from '@/lib/format';
import { cn } from '@/lib/cn';

/**
 * Every status is shown as icon + text, never colour alone, so it stays readable for
 * colour-blind users and in greyscale screenshots.
 */
interface Tone {
  icon: LucideIcon;
  label: string;
  color: string; // icon colour
  surface: string; // badge background + border
}

function Badge({ tone, className, plain }: { tone: Tone; className?: string; plain?: boolean }) {
  const Icon = tone.icon;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md text-xs whitespace-nowrap text-ink',
        !plain && 'border px-2 py-0.5',
        !plain && tone.surface,
        className,
      )}
    >
      <Icon className={cn('size-3.5', tone.color)} aria-hidden />
      {tone.label}
    </span>
  );
}

const HEALTH: Record<HealthStatus, Tone> = {
  healthy: { icon: CheckCircle2, label: 'Healthy', color: 'text-good', surface: 'border-good/25 bg-good/10' },
  warning: { icon: AlertTriangle, label: 'Warning', color: 'text-warn', surface: 'border-warn/25 bg-warn/10' },
  critical: { icon: XOctagon, label: 'Critical', color: 'text-crit-ink', surface: 'border-crit/35 bg-crit/12' },
  unknown: { icon: CircleDashed, label: 'No data', color: 'text-ink-3', surface: 'border-line-strong bg-surface-2' },
};

/** `plain` drops the pill background, for use inside legends and dense lists. */
export function HealthBadge({ status, className, plain }: { status: HealthStatus; className?: string; plain?: boolean }) {
  return <Badge tone={HEALTH[status]} className={className} plain={plain} />;
}

const SEVERITY: Record<IncidentSeverity, Omit<Tone, 'label'>> = {
  low: { icon: CircleDot, color: 'text-ink-3', surface: 'border-line-strong bg-surface-2' },
  medium: { icon: AlertTriangle, color: 'text-warn', surface: 'border-warn/25 bg-warn/10' },
  high: { icon: AlertTriangle, color: 'text-serious', surface: 'border-serious/30 bg-serious/10' },
  critical: { icon: XOctagon, color: 'text-crit-ink', surface: 'border-crit/35 bg-crit/12' },
};

export function SeverityBadge({ severity, className }: { severity: IncidentSeverity; className?: string }) {
  return <Badge tone={{ ...SEVERITY[severity], label: SEVERITY_LABELS[severity] }} className={className} />;
}

const STATUS: Record<IncidentStatus, Omit<Tone, 'label'>> = {
  open: { icon: CircleDot, color: 'text-crit-ink', surface: 'border-line-strong bg-surface-2' },
  acknowledged: { icon: Eye, color: 'text-accent', surface: 'border-line-strong bg-surface-2' },
  investigating: { icon: Search, color: 'text-serious', surface: 'border-line-strong bg-surface-2' },
  resolved: { icon: ShieldCheck, color: 'text-good', surface: 'border-line bg-transparent' },
};

export function IncidentStatusBadge({ status, className }: { status: IncidentStatus; className?: string }) {
  return <Badge tone={{ ...STATUS[status], label: STATUS_LABELS[status] }} className={className} />;
}

export function SourceBadge({ source }: { source: 'automated' | 'manual' }) {
  const Icon = source === 'automated' ? Bot : User;
  return (
    <span className="inline-flex items-center gap-1 text-xs text-ink-3">
      <Icon className="size-3.5" aria-hidden />
      {source === 'automated' ? 'Automated' : 'Manual'}
    </span>
  );
}

const ENV_STYLE: Record<Environment, string> = {
  production: 'text-ink-2 border-line-strong',
  staging: 'text-ink-3 border-line',
  development: 'text-ink-3 border-line border-dashed',
};

export function EnvironmentTag({ environment }: { environment: Environment }) {
  return (
    <span className={cn('rounded border px-1.5 py-px font-mono text-[11px] uppercase tracking-wide', ENV_STYLE[environment])}>
      {environment.slice(0, 4)}
    </span>
  );
}

/** Small status dot for dense lists (always accompanied by text elsewhere in the row). */
export function HealthDot({ status }: { status: HealthStatus }) {
  const color = { healthy: 'bg-good', warning: 'bg-warn', critical: 'bg-crit', unknown: 'bg-unknown' }[status];
  return <span className={cn('inline-block size-2 shrink-0 rounded-full', color, status === 'critical' && 'animate-pulse')} aria-hidden />;
}
