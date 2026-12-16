import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { createApp } from '../src/app.js';
import { EnvironmentValidationError, validateEnvironment } from '../src/config/environment.js';

describe('GET /health', () => {
  it('reports that the server is available', async () => {
    const response = await request(createApp()).get('/health');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      status: 'ok',
      service: 'sketchboard-server',
    });
    expect(new Date(response.body.timestamp).toString()).not.toBe('Invalid Date');
  });
});

describe('validateEnvironment', () => {
  it('supports loopback staging without changing the default container listener', () => {
    expect(validateEnvironment({}).BIND_HOST).toBe('0.0.0.0');
    expect(validateEnvironment({ BIND_HOST: '127.0.0.1' }).BIND_HOST).toBe('127.0.0.1');
    expect(() => validateEnvironment({ BIND_HOST: 'invalid' })).toThrow(EnvironmentValidationError);
  });
  it('rejects a port outside the TCP range with a useful typed error', () => {
    expect(() => validateEnvironment({ PORT: '70000' })).toThrow(EnvironmentValidationError);
  });
  it('requires an explicit bounded proxy chain and secure production origin and secret', () => {
    expect(validateEnvironment({}).TRUST_PROXY_HOPS).toBe(0);
    expect(() => validateEnvironment({ TRUST_PROXY_HOPS: '-1' })).toThrow(
      EnvironmentValidationError,
    );
    expect(() => validateEnvironment({ TRUST_PROXY_HOPS: '11' })).toThrow(
      EnvironmentValidationError,
    );
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'production',
        FRONTEND_ORIGIN: 'http://example.test',
        JWT_SECRET: 'x'.repeat(32),
        MONGODB_URI: 'mongodb://localhost/test',
      }),
    ).toThrow(EnvironmentValidationError);
    expect(() =>
      validateEnvironment({ NODE_ENV: 'production', FRONTEND_ORIGIN: 'https://example.test' }),
    ).toThrow(EnvironmentValidationError);
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'production',
        FRONTEND_ORIGIN: 'https://example.test',
        JWT_SECRET: 'x'.repeat(32),
      }),
    ).toThrow('MONGODB_URI');
  });
});
