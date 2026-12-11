import { useId } from 'react';
import type { ThresholdPair } from '@/lib/types';
import { cn } from '@/lib/cn';

interface MetricSliderProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step: number;
  unit: string;
  thresholds: ThresholdPair;
  disabled?: boolean;
}

/** Range input with the service's warning/critical thresholds marked on the track. */
export function MetricSlider({ label, value, onChange, min, max, step, unit, thresholds, disabled }: MetricSliderProps) {
  const id = useId();
  const pct = (n: number) => `${((Math.min(max, Math.max(min, n)) - min) / (max - min)) * 100}%`;
  const level = value >= thresholds.critical ? 'critical' : value >= thresholds.warning ? 'warning' : 'normal';

  return (
    <div className={cn(disabled && 'opacity-50')}>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm text-ink">
          {label}
        </label>
        <span className="flex items-baseline gap-2">
          <span
            className={cn(
              'text-[11px] uppercase tracking-wide',
              { normal: 'text-ink-3', warning: 'text-warn', critical: 'text-crit-ink' }[level],
            )}
          >
            {level === 'normal' ? 'below warning' : `≥ ${level}`}
          </span>
          <input
            type="number"
            aria-label={`${label} value`}
            min={min}
            max={max}
            step={step}
            value={value}
            disabled={disabled}
            onChange={(e) => onChange(Math.min(max, Math.max(min, Number(e.target.value) || min)))}
            className="w-20 rounded-md border border-line bg-canvas px-2 py-1 text-right font-mono text-sm tabular focus:border-accent focus:outline-none"
          />
          <span className="w-5 text-xs text-ink-3">{unit}</span>
        </span>
      </div>
      <div className="relative mt-3">
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(Number(e.target.value))}
          className="relative z-10 w-full cursor-pointer"
          aria-valuetext={`${value}${unit}, ${level === 'normal' ? 'below warning threshold' : `at or above ${level} threshold`}`}
        />
        {/* Threshold markers */}
        <div className="pointer-events-none absolute inset-x-0 top-full mt-1 h-4 text-[10px] text-ink-3" aria-hidden>
          <span className="absolute border-l border-warn/70 pl-1" style={{ left: pct(thresholds.warning) }}>
            warn {thresholds.warning}
          </span>
          <span className="absolute border-l border-crit pl-1" style={{ left: pct(thresholds.critical) }}>
            crit {thresholds.critical}
          </span>
        </div>
      </div>
    </div>
  );
}
