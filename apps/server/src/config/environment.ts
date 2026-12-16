import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';
import { randomBytes } from 'node:crypto';

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
// This relative path remains valid for both `src/config` and the compiled `dist/config` directory.
const environmentFilePath = path.resolve(currentDirectory, '../../../../.env');

if (existsSync(environmentFilePath)) {
  const environmentLoadResult = dotenv.config({ path: environmentFilePath });

  if (environmentLoadResult.error !== undefined) {
    throw new Error(`Unable to load the environment file at ${environmentFilePath}.`, {
      cause: environmentLoadResult.error,
    });
  }
}

const environmentSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  // Local release checks must not expose their disposable test accounts on the LAN.
  BIND_HOST: z.enum(['127.0.0.1', '0.0.0.0']).default('0.0.0.0'),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(10).default(0),
  FRONTEND_ORIGIN: z.string().url().default('http://localhost:5173'),
  JWT_SECRET: z.string().min(32).optional(),
  MONGODB_URI: z
    .string()
    .min(1)
    .refine((value) => /^mongodb(\+srv)?:\/\//.test(value), 'Must be a MongoDB URI.')
    .default('mongodb://127.0.0.1:27017/sketchboard'),
});

/** Raised when startup configuration is invalid and the server cannot safely start. */
export class EnvironmentValidationError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = 'EnvironmentValidationError';
  }
}

/**
 * Converts process environment values into a safe, typed server configuration.
 * Invalid values are reported before the HTTP listener opens, preventing a partially configured service.
 */
export function validateEnvironment(values: NodeJS.ProcessEnv) {
  const parsedEnvironment = environmentSchema.safeParse(values);

  if (!parsedEnvironment.success) {
    const details = parsedEnvironment.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');

    throw new EnvironmentValidationError(`Invalid server environment configuration: ${details}`);
  }

  if (parsedEnvironment.data.NODE_ENV === 'production' && !parsedEnvironment.data.JWT_SECRET)
    throw new EnvironmentValidationError(
      'JWT_SECRET must contain at least 32 characters in production.',
    );
  if (parsedEnvironment.data.NODE_ENV === 'production' && !values.MONGODB_URI)
    throw new EnvironmentValidationError('MONGODB_URI is required in production.');

  const origin = new URL(parsedEnvironment.data.FRONTEND_ORIGIN);
  if (
    origin.origin !== parsedEnvironment.data.FRONTEND_ORIGIN ||
    !['http:', 'https:'].includes(origin.protocol) ||
    (parsedEnvironment.data.NODE_ENV === 'production' && origin.protocol !== 'https:')
  )
    throw new EnvironmentValidationError(
      'FRONTEND_ORIGIN must be an exact HTTP origin (HTTPS in production).',
    );

  return {
    ...parsedEnvironment.data,
    JWT_SECRET: parsedEnvironment.data.JWT_SECRET ?? randomBytes(48).toString('hex'),
  };
}

export const environment = validateEnvironment(process.env);
