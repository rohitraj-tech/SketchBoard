import { expect, it, vi } from 'vitest';
import { probeService, stagingOrigin } from '../src/operations/probe.js';

const origin = 'https://board-stage.onrender.com';
it('limits scheduled requests to the exact HTTPS staging origin', () => {
  expect(stagingOrigin(origin)).toBe(origin);
  for (const input of [
    undefined,
    'http://board.onrender.com',
    'https://localhost',
    origin + '/x',
    origin + '.example.test',
    'https://user@board.onrender.com',
  ])
    expect(() => stagingOrigin(input)).toThrow('STAGING_ORIGIN');
});

it('rejects startup HTML and reports a readiness failure without leaking its body', async () => {
  const request = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(new Response('Loading'))
    .mockResolvedValueOnce(Response.json({ status: 'ok', service: 'sketchboard-server' }))
    .mockResolvedValueOnce(
      Response.json({ status: 'unavailable', details: 'private' }, { status: 503 }),
    );
  await expect(probeService(origin, request)).rejects.toThrow(/^Staging probe failed at \/health$/);
  await expect(probeService(origin, request)).rejects.toThrow(/^Staging probe failed at \/ready$/);
  expect(request).toHaveBeenLastCalledWith(
    origin + '/ready',
    expect.objectContaining({ redirect: 'error' }),
  );
});
