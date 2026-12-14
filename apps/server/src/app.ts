import express from 'express';
import { requestContext } from './middleware/requestContext.js';
import { errorHandler } from './middleware/errors.js';
import { routes } from './routes/index.js';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { rateLimit } from 'express-rate-limit';
import { environment } from './config/environment.js';
import { csrf } from './middleware/security.js';
import auth from './routes/auth.js';
import boards from './routes/boards.js';

/** Construct the application separately from its listener for deterministic integration tests. */
export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(requestContext);
  // Explicit origin allowlist and strict same-site cookies prevent credentialed cross-origin reads.
  app.use(cors({ origin: environment.FRONTEND_ORIGIN, credentials: true }));
  app.use(
    '/api',
    rateLimit({ windowMs: 60_000, limit: 180, standardHeaders: 'draft-7', legacyHeaders: false }),
  );
  app.use(cookieParser());
  // Reject oversized inputs before parsing and avoid compression bombs on the JSON endpoint.
  app.use(express.json({ limit: '1mb', strict: true, inflate: false }));
  app.use('/api', csrf);
  app.use('/api/auth', auth);
  app.use('/api/boards', boards);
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
