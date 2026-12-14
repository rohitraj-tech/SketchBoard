import express from 'express';

import type { HealthStatus } from '@sketchboard/shared';

/**
 * Creates the HTTP application without binding a network port.
 * Keeping construction separate from startup makes endpoint behavior straightforward to test.
 */
export function createApp() {
  const app = express();

  app.get('/health', (_request, response) => {
    const healthStatus: HealthStatus = {
      status: 'ok',
      service: 'sketchboard-server',
      timestamp: new Date().toISOString(),
    };

    response.status(200).json(healthStatus);
  });

  return app;
}
