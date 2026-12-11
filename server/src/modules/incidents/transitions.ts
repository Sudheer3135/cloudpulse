import { AppError } from '../../utils/AppError.js';
import type { IncidentSeverity, IncidentStatus } from './incident.model.js';

/**
 * Incident lifecycle (state machine):
 *
 *   open          -> acknowledged | investigating
 *   acknowledged  -> investigating | resolved
 *   investigating -> resolved
 *   resolved      -> (final; a new breach after resolution opens a new incident)
 *
 * Resolving always requires a resolution note.
 */
export const ALLOWED_TRANSITIONS: Record<IncidentStatus, readonly IncidentStatus[]> = {
  open: ['acknowledged', 'investigating'],
  acknowledged: ['investigating', 'resolved'],
  investigating: ['resolved'],
  resolved: [],
};

export function canTransition(from: IncidentStatus, to: IncidentStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function assertTransition(from: IncidentStatus, to: IncidentStatus, resolutionNote?: string): void {
  if (from === to) {
    throw new AppError(409, 'INVALID_STATUS_TRANSITION', `Incident is already ${from}`);
  }
  if (!canTransition(from, to)) {
    const allowed = ALLOWED_TRANSITIONS[from];
    const hint = allowed.length ? `Allowed next statuses: ${allowed.join(', ')}` : 'Resolved incidents cannot be changed';
    throw new AppError(409, 'INVALID_STATUS_TRANSITION', `Cannot move incident from ${from} to ${to}. ${hint}`, {
      from,
      to,
      allowed,
    });
  }
  if (to === 'resolved' && !resolutionNote?.trim()) {
    throw AppError.badRequest('A resolution note is required to resolve an incident');
  }
}

const SEVERITY_RANK: Record<IncidentSeverity, number> = { low: 0, medium: 1, high: 2, critical: 3 };

export function isMoreSevere(a: IncidentSeverity, b: IncidentSeverity): boolean {
  return SEVERITY_RANK[a] > SEVERITY_RANK[b];
}
