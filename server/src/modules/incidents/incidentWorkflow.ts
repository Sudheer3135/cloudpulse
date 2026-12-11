import { IncidentModel, formatIncidentNumber, type IncidentStatus } from './incident.model.js';
import { assertTransition } from './transitions.js';
import { logActivity } from '../activity/activity.js';
import { AppError } from '../../utils/AppError.js';
import type { Actor } from '../../utils/actor.js';

const STATUS_LABEL: Record<IncidentStatus, string> = {
  open: 'Open',
  acknowledged: 'Acknowledged',
  investigating: 'Investigating',
  resolved: 'Resolved',
};

/**
 * Move an incident to a new status on behalf of a user.
 *
 * The update filter includes the status we validated against ({ status: from }). If someone else
 * changed the incident between our read and our write, nothing matches and we return 409 instead
 * of silently overwriting their change (optimistic concurrency).
 */
export async function changeIncidentStatus(incidentId: string, to: IncidentStatus, actor: Actor, note?: string) {
  const incident = await IncidentModel.findById(incidentId);
  if (!incident) throw AppError.notFound('Incident');
  const from = incident.status;
  assertTransition(from, to, note);

  const now = new Date();
  const label = formatIncidentNumber(incident.number);
  const set: Record<string, unknown> = { status: to };
  const unset: Record<string, ''> = {};

  // Moving straight from open to investigating still counts as acknowledging it.
  if ((to === 'acknowledged' || to === 'investigating') && !incident.acknowledgedAt) {
    set.acknowledgedAt = now;
    set.acknowledgedBy = actor;
  }
  if (to === 'resolved') {
    set.resolvedAt = now;
    set.resolvedBy = actor;
    set.resolutionNote = note!.trim();
    // Releases the duplicate guard: a future breach of the same metric opens a NEW incident.
    unset.dedupeKey = '';
  }

  const base = `Status changed from ${STATUS_LABEL[from]} to ${STATUS_LABEL[to]}`;
  const message = note?.trim() ? `${base}: ${note.trim()}` : base;

  const updated = await IncidentModel.findOneAndUpdate(
    { _id: incident._id, status: from },
    {
      $set: set,
      ...(Object.keys(unset).length > 0 && { $unset: unset }),
      $push: { timeline: { type: 'status_changed', from, to, message, actor, at: now } },
    },
    { returnDocument: 'after' },
  );
  if (!updated) {
    throw AppError.conflict('This incident was updated by someone else. Refresh and try again.');
  }

  await logActivity({
    action: 'incident.status_changed',
    entityType: 'incident',
    entityId: incident._id,
    entityLabel: label,
    message: to === 'resolved' ? `${label} resolved: ${note!.trim()}` : `${label} moved from ${from} to ${to}`,
    actor,
  });
  return updated;
}
