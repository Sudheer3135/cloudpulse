import type { ThresholdPair } from '@/lib/types';
import { cn } from '@/lib/cn';

interface ThresholdMeterProps {
  value: number | null | undefined;
  thresholds: ThresholdPair;
  /** Upper end of the scale (100 for percentages). */
  max: number;
  label: string;
}

/**
 * A horizontal bar showing a value against its warning and critical thresholds.
 * The fill colour reflects the level; tick marks show where the thresholds are.
 */
export function ThresholdMeter({ value, thresholds, max, label }: ThresholdMeterProps) {
  const pct = (n: number) => Math.min(100, Math.max(0, (n / max) * 100));
  const level = value == null ? 'none' : value >= thresholds.critical ? 'critical' : value >= thresholds.warning ? 'warning' : 'ok';
  const fill = { none: 'bg-unknown', ok: 'bg-good', warning: 'bg-warn', critical: 'bg-crit' }[level];

  return (
    <div
      className="relative h-1.5 w-full rounded-full bg-surface-3"
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value ?? undefined}
    >
      <div
        className={cn('h-full rounded-full transition-[width] duration-500', fill)}
        style={{ width: `${value == null ? 0 : pct(value)}%` }}
      />
      <span className="absolute -top-0.5 h-2.5 w-px bg-warn/80" style={{ left: `${pct(thresholds.warning)}%` }} aria-hidden />
      <span className="absolute -top-0.5 h-2.5 w-px bg-crit" style={{ left: `${pct(thresholds.critical)}%` }} aria-hidden />
    </div>
  );
}
