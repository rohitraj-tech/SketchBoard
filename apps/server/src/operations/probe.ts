/** Restrict the external monitor to one public Render hostname. Reject credentials,
 * paths, ports and redirects rather than trusting a repository variable as a URL. */
export function stagingOrigin(value: string | undefined): string {
  if (!value || !/^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.onrender\.com$/.test(value))
    throw Error('Set STAGING_ORIGIN to the exact HTTPS origin of the staging Render service.');
  return value;
}

/** A successful HTTP response from a startup page or SPA cannot prove readiness.
 * Only report paths and timings. A remote response might contain sensitive data. */
export async function probeService(origin: string, request: typeof fetch = fetch) {
  const timings: Record<string, number> = {};
  for (const path of ['/health', '/ready']) {
    const started = performance.now();
    try {
      const response = await request(origin + path, {
        redirect: 'error',
        headers: { 'Cache-Control': 'no-cache' },
        signal: AbortSignal.timeout(10_000),
      });
      if (
        response.status !== 200 ||
        !response.headers.get('content-type')?.includes('application/json')
      )
        throw Error('Unexpected probe response.');
      const body = (await response.json()) as Record<string, unknown>;
      const valid =
        path === '/health'
          ? body.status === 'ok' && body.service === 'sketchboard-server'
          : body.status === 'ready' && body.database === 'connected';
      if (!valid) throw Error('Unexpected status.');
      timings[path] = Math.round(performance.now() - started);
    } catch {
      throw Error('Staging probe failed at ' + path);
    }
  }
  return timings;
}
