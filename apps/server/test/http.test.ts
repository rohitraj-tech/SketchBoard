import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

describe('HTTP middleware and operational routes', () => {
  const app = createApp();
  it('provides independent liveness and unavailable readiness with correlated request IDs', async () => {
    const health = await request(app).get('/health');
    expect(health.status).toBe(200);
    expect(health.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    const ready = await request(app).get('/ready');
    expect(ready.status).toBe(503);
    expect(ready.body.database).toBe('disconnected');
  });
  it('returns safe errors for malformed, oversized and unknown requests', async () => {
    const invalid = await request(app)
      .post('/health')
      .set('Content-Type', 'application/json')
      .send('{');
    expect(invalid.status).toBe(400);
    expect(invalid.body.error).toMatchObject({
      code: 'INVALID_JSON',
      requestId: invalid.headers['x-request-id'],
    });
    const large = await request(app)
      .post('/health')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ data: 'x'.repeat(1024 * 1024) }));
    expect(large.status).toBe(413);
    expect(large.body.error.code).toBe('PAYLOAD_TOO_LARGE');
    const missing = await request(app).get('/missing?token=secret');
    expect(missing.status).toBe(404);
    expect(JSON.stringify(missing.body)).not.toContain('secret');
  });
  it('serves the production frontend without masking API and operational routes', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sketchboard-web-'));
    const index = path.join(root, 'index.html');
    writeFileSync(index, '<!doctype html><title>SketchBoard</title>');
    try {
      const production = createApp(root);
      expect((await request(production).get('/')).text).toContain('<title>SketchBoard</title>');
      expect((await request(production).get('/health')).body.status).toBe('ok');
      const missing = await request(production).get('/api/not-a-route');
      expect(missing.status).toBe(404);
      expect(missing.body.error.code).toBe('NOT_FOUND');
    } finally {
      unlinkSync(index);
      rmdirSync(root);
    }
  });
});
