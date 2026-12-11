import { Router } from 'express';
import * as controller from './service.controller.js';
import { requireRole } from '../../middleware/auth.js';

/** Mounted behind requireAuth. Deleting a service is restricted to admins. */
export const serviceRoutes = Router();

serviceRoutes.get('/', controller.listServices);
serviceRoutes.post('/', controller.createService);
serviceRoutes.get('/:id', controller.getService);
serviceRoutes.patch('/:id', controller.updateService);
serviceRoutes.delete('/:id', requireRole('admin'), controller.deleteService);
serviceRoutes.get('/:id/metrics', controller.getServiceMetrics);
