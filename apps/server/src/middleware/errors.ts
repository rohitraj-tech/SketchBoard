import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { log } from '../config/logger.js';

/** Return stable public errors while recording only safe diagnostic metadata. */
export const errorHandler: ErrorRequestHandler = (error: unknown, _request, response, _next) => {
  // Express identifies error middleware by its four-argument signature.
  void _next;
  let status = 500,
    code = 'INTERNAL_ERROR',
    message = 'An unexpected error occurred.';
  if (error instanceof ZodError) {
    status = 400;
    code = 'VALIDATION_ERROR';
    message = 'Request validation failed.';
  } else if (error instanceof SyntaxError && 'status' in error && error.status === 400) {
    status = 400;
    code = 'INVALID_JSON';
    message = 'Request body must be valid JSON.';
  } else if (error instanceof Error && 'status' in error && error.status === 413) {
    status = 413;
    code = 'PAYLOAD_TOO_LARGE';
    message = 'Request body exceeds the configured limit.';
  } else if (error instanceof Error && 'status' in error && error.status === 415) {
    status = 415;
    code = 'UNSUPPORTED_MEDIA_TYPE';
    message = 'Unsupported request encoding.';
  } else if (error instanceof Error && error.name === 'MongoServerSelectionError') {
    status = 503;
    code = 'DATABASE_UNAVAILABLE';
    message = 'Database is unavailable.';
  }
  const requestId = String(response.locals.requestId);
  if (status >= 500)
    log('error', 'request_failed', {
      requestId,
      status,
      errorName: error instanceof Error ? error.name : 'UnknownError',
    });
  response.status(status).json({ error: { code, message, requestId } });
};
