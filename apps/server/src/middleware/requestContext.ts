import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';
import { log } from '../config/logger.js';

/** Generate the identifier locally instead of trusting unverified client input. */
export const requestContext: RequestHandler = (request, response, next) => {
  const requestId = randomUUID(),
    start = performance.now();
  response.locals.requestId = requestId;
  response.setHeader('X-Request-Id', requestId);
  response.once('finish', () =>
    log('info', 'http_request', {
      requestId,
      method: request.method,
      status: response.statusCode,
      durationMs: Math.round(performance.now() - start),
    }),
  );
  next();
};
