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
  it('rejects a port outside the TCP range with a useful typed error', () => {
    expect(() => validateEnvironment({ PORT: '70000' })).toThrow(EnvironmentValidationError);
  });
});
