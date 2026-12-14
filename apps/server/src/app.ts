import express from 'express';
import { requestContext } from './middleware/requestContext.js';
import { errorHandler } from './middleware/errors.js';
import { routes } from './routes/index.js';

/** Construct the application separately from its listener for deterministic integration tests. */
export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(requestContext);
  // Reject oversized inputs before parsing and avoid compression bombs on the JSON endpoint.
  app.use(express.json({ limit: '1mb', strict: true, inflate: false }));
  app.use(routes);
  app.use((_request, response) =>
    response.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'Route not found.',
        requestId: response.locals.requestId,
      },
    }),
  );
  app.use(errorHandler);
  return app;
}
