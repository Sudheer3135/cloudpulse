import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { HealthBadge, SeverityBadge } from './status/Badges';
import { ThresholdMeter } from './status/ThresholdMeter';
import { IncidentTimeline } from '@/pages/incidents/IncidentTimeline';
import type { TimelineEntry } from '@/lib/types';

describe('status badges', () => {
  it('always show a text label, not colour alone', () => {
    render(
      <>
        <HealthBadge status="critical" />
        <HealthBadge status="unknown" />
        <SeverityBadge severity="medium" />
      </>,
    );
    expect(screen.getByText('Critical')).toBeInTheDocument();
    expect(screen.getByText('No data')).toBeInTheDocument();
    expect(screen.getByText('Medium')).toBeInTheDocument();
  });
});

describe('ThresholdMeter', () => {
  it('exposes the value to assistive technology', () => {
    render(<ThresholdMeter value={82} thresholds={{ warning: 70, critical: 90 }} max={100} label="CPU" />);
    const meter = screen.getByRole('meter', { name: 'CPU' });
    expect(meter).toHaveAttribute('aria-valuenow', '82');
    expect(meter).toHaveAttribute('aria-valuemax', '100');
  });

  it('caps the bar at 100% for values above the scale', () => {
    const { container } = render(<ThresholdMeter value={250} thresholds={{ warning: 70, critical: 90 }} max={100} label="CPU" />);
    const fill = container.querySelector('[role="meter"] > div') as HTMLElement;
    expect(fill.style.width).toBe('100%');
  });
});

describe('IncidentTimeline', () => {
  const entries: TimelineEntry[] = [
    {
      _id: '1',
      type: 'created',
      message: 'Incident opened automatically',
      actor: { id: null, name: 'CloudPulse Monitor' },
      at: new Date().toISOString(),
    },
    {
      _id: '2',
      type: 'status_changed',
      from: 'open',
      to: 'acknowledged',
      message: 'Status changed from Open to Acknowledged',
      actor: { id: 'u1', name: 'Riya Kapoor' },
      at: new Date().toISOString(),
    },
    { _id: '3', type: 'note', message: 'Rolling back', actor: { id: 'u1', name: 'Riya Kapoor' }, at: new Date().toISOString() },
  ];

  it('renders every entry in order with its label and actor', () => {
    render(<IncidentTimeline entries={entries} />);
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent('Opened');
    expect(items[0]).toHaveTextContent('CloudPulse Monitor');
    expect(items[1]).toHaveTextContent('Status changed');
    expect(items[2]).toHaveTextContent('Rolling back');
  });
});
