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
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Both src/app.ts and dist/app.js sit two directories below apps/, so the same path works
// in tests and after compilation. Serving one origin keeps strict cookies and WebSockets aligned.
const productionWebRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../web/dist',
);

/** Construct the application separately from its listener for deterministic integration tests. */
export function createApp(
  webRoot = environment.NODE_ENV === 'production' ? productionWebRoot : '',
) {
  const app = express();
  app.disable('x-powered-by');
  // Trust only the explicitly configured proxy chain; a guessed value permits IP spoofing.
  app.set('trust proxy', environment.TRUST_PROXY_HOPS);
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
  if (webRoot) {
    const assets = express.static(webRoot, { index: 'index.html', fallthrough: true });
    app.use((request, response, next) => {
      // Never let an asset or SPA fallback mask a missing API or Socket.IO endpoint.
      if (
        request.path === '/api' ||
        request.path.startsWith('/api/') ||
        request.path.startsWith('/socket.io')
      )
        return next();
      return assets(request, response, next);
    });
  }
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
