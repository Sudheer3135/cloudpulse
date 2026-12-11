import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from 'recharts';
import type { NameType, ValueType } from 'recharts/types/component/DefaultTooltipContent';
import { Activity } from 'lucide-react';
import type { MetricPoint, ThresholdPair } from '@/lib/types';
import { formatClock, formatMetric, METRIC_LABELS } from '@/lib/format';
import { EmptyState, Skeleton } from '@/components/ui/States';

type ChartMetric = 'cpu' | 'memory' | 'responseTimeMs';

const FIELDS: Record<ChartMetric, { avg: keyof MetricPoint; max: keyof MetricPoint }> = {
  cpu: { avg: 'avgCpu', max: 'maxCpu' },
  memory: { avg: 'avgMemory', max: 'maxMemory' },
  responseTimeMs: { avg: 'avgResponseTimeMs', max: 'maxResponseTimeMs' },
};

const SERIES = {
  avg: { color: 'var(--color-series-1)', label: 'Average' },
  max: { color: 'var(--color-series-2)', label: 'Peak' },
};

interface MetricChartProps {
  data: MetricPoint[] | undefined;
  metric: ChartMetric;
  loading?: boolean;
  /** Draw warning/critical reference lines (single-service view). */
  thresholds?: ThresholdPair;
  height?: number;
}

/**
 * Average and peak of one metric over time. Peak is dashed as a second visual cue besides colour.
 * One measure per chart (no dual axes); a hidden table gives screen readers the same numbers.
 */
export function MetricChart({ data, metric, loading, thresholds, height = 200 }: MetricChartProps) {
  if (loading && !data) {
    return (
      <div style={{ height: height + 24 }}>
        <Skeleton className="h-full w-full" />
      </div>
    );
  }
  if (!data || data.length === 0) {
    return (
      <EmptyState
        icon={<Activity className="size-4" />}
        title="No samples in this range"
        description="Samples appear as the simulator records them."
      />
    );
  }

  const { avg, max } = FIELDS[metric];
  // Numeric time axis: gaps in the data (e.g. while the server was stopped) keep their real width.
  const points = data.map((p) => ({ ...p, time: new Date(p.t).getTime() }));
  const isPercent = metric !== 'responseTimeMs';
  const peak = Math.max(0, ...data.map((p) => Number(p[max] ?? 0)));
  const yMax = isPercent ? 100 : Math.ceil((Math.max(peak, thresholds ? thresholds.critical * 1.1 : 0) * 1.1) / 100) * 100 || 100;

  return (
    <figure className="m-0">
      <Legend />
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
            <CartesianGrid stroke="var(--color-line)" strokeDasharray="0" vertical={false} />
            <XAxis
              dataKey="time"
              type="number"
              scale="time"
              domain={['dataMin', 'dataMax']}
              tickFormatter={formatClock}
              tick={{ fill: 'var(--color-ink-3)', fontSize: 11 }}
              tickLine={false}
              axisLine={{ stroke: 'var(--color-line)' }}
              minTickGap={32}
            />
            <YAxis
              domain={[0, yMax]}
              tickFormatter={(v: number) => (isPercent ? `${v}%` : v >= 1000 ? `${(v / 1000).toFixed(1)}s` : `${v}ms`)}
              tick={{ fill: 'var(--color-ink-3)', fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              width={52}
              tickCount={5}
            />
            {thresholds && (
              <>
                <ReferenceLine
                  y={thresholds.warning}
                  stroke="var(--color-warn)"
                  strokeOpacity={0.7}
                  strokeDasharray="2 4"
                  ifOverflow="extendDomain"
                  label={{
                    value: `warn ${formatMetric(metric, thresholds.warning)}`,
                    position: 'insideTopRight',
                    fill: 'var(--color-ink-3)',
                    fontSize: 10,
                  }}
                />
                <ReferenceLine
                  y={thresholds.critical}
                  stroke="var(--color-crit)"
                  strokeOpacity={0.8}
                  strokeDasharray="2 4"
                  ifOverflow="extendDomain"
                  label={{
                    value: `crit ${formatMetric(metric, thresholds.critical)}`,
                    position: 'insideTopRight',
                    fill: 'var(--color-ink-3)',
                    fontSize: 10,
                  }}
                />
              </>
            )}
            <Tooltip
              content={(props) => <ChartTooltip {...props} metric={metric} />}
              cursor={{ stroke: 'var(--color-line-strong)', strokeWidth: 1 }}
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey={max}
              name={SERIES.max.label}
              stroke={SERIES.max.color}
              strokeWidth={2}
              strokeDasharray="5 3"
              dot={false}
              activeDot={{ r: 4, strokeWidth: 2, stroke: 'var(--color-surface)' }}
              isAnimationActive={false}
              connectNulls
            />
            <Line
              type="monotone"
              dataKey={avg}
              name={SERIES.avg.label}
              stroke={SERIES.avg.color}
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4, strokeWidth: 2, stroke: 'var(--color-surface)' }}
              isAnimationActive={false}
              connectNulls
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <table className="sr-only">
        <caption>{METRIC_LABELS[metric]} average and peak per time bucket</caption>
        <thead>
          <tr>
            <th>Time</th>
            <th>Average</th>
            <th>Peak</th>
          </tr>
        </thead>
        <tbody>
          {data.map((p) => (
            <tr key={p.t}>
              <td>{formatClock(p.t)}</td>
              <td>{formatMetric(metric, p[avg] as number | null)}</td>
              <td>{formatMetric(metric, p[max] as number | null)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

function Legend() {
  return (
    <div className="mb-2 flex gap-4 text-xs text-ink-3" aria-hidden>
      <span className="inline-flex items-center gap-1.5">
        <svg width="16" height="4">
          <line x1="0" y1="2" x2="16" y2="2" stroke={SERIES.avg.color} strokeWidth="2" />
        </svg>
        {SERIES.avg.label}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <svg width="16" height="4">
          <line x1="0" y1="2" x2="16" y2="2" stroke={SERIES.max.color} strokeWidth="2" strokeDasharray="5 3" />
        </svg>
        {SERIES.max.label}
      </span>
    </div>
  );
}

function ChartTooltip({ active, payload, metric }: TooltipContentProps<ValueType, NameType> & { metric: ChartMetric }) {
  if (!active || !payload?.length) return null;
  const point = payload[0]!.payload as MetricPoint;
  const { avg, max } = FIELDS[metric];
  return (
    <div className="rounded-lg border border-line-strong bg-surface-2 px-3 py-2 text-xs shadow-xl shadow-black/40">
      <div className="mb-1.5 text-ink-3">{formatClock(point.t)}</div>
      <Row color={SERIES.avg.color} label="Average" value={formatMetric(metric, point[avg] as number | null)} />
      <Row color={SERIES.max.color} label="Peak" value={formatMetric(metric, point[max] as number | null)} dashed />
      {point.availabilityPct < 100 && <div className="mt-1.5 text-crit-ink">Available {point.availabilityPct}% of samples</div>}
      <div className="mt-1 text-ink-3">{point.samples} samples</div>
    </div>
  );
}

function Row({ color, label, value, dashed }: { color: string; label: string; value: string; dashed?: boolean }) {
  return (
    <div className="flex items-center gap-2 py-0.5">
      <svg width="12" height="4" aria-hidden>
        <line x1="0" y1="2" x2="12" y2="2" stroke={color} strokeWidth="2" strokeDasharray={dashed ? '4 2' : undefined} />
      </svg>
      <span className="text-ink-2">{label}</span>
      <span className="ml-auto pl-4 font-mono text-ink tabular">{value}</span>
    </div>
  );
}
