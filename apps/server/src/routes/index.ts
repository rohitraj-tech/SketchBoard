import { Router } from 'express';
import { health, readiness } from '../controllers/healthController.js';
/** Public operational probes contain no database credentials or board contents. */
export const routes = Router();
routes.get('/health', health);
routes.get('/ready', readiness);
