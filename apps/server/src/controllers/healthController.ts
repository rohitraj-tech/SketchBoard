import type { RequestHandler } from 'express';
import type { HealthStatus, ReadinessStatus } from '@sketchboard/shared';
import { databaseReady } from '../config/database.js';

/** Liveness is intentionally independent of MongoDB so an outage does not cause restart loops. */
export const health: RequestHandler = (_request, response) => {
  const status: HealthStatus = {
    status: 'ok',
    service: 'sketchboard-server',
    timestamp: new Date().toISOString(),
  };
  response.set('Cache-Control', 'no-store').json(status);
};
/** Readiness only becomes healthy after MongoDB is connected. */
export const readiness: RequestHandler = async (_request, response) => {
  const ready = await databaseReady();
  const status: ReadinessStatus = {
    status: ready ? 'ready' : 'unavailable',
    database: ready ? 'connected' : 'disconnected',
  };
  response
    .set('Cache-Control', 'no-store')
    .status(ready ? 200 : 503)
    .json(status);
};
