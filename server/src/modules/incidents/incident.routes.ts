import { Router } from 'express';
import * as controller from './incident.controller.js';

/** Mounted behind requireAuth: every signed-in engineer can work incidents. */
export const incidentRoutes = Router();

incidentRoutes.get('/', controller.listIncidents);
incidentRoutes.post('/', controller.createIncident);
incidentRoutes.get('/:id', controller.getIncident);
incidentRoutes.patch('/:id/status', controller.updateIncidentStatus);
incidentRoutes.post('/:id/notes', controller.addIncidentNote);
