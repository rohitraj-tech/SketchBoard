/** JSON requests carry cookies automatically. A single refresh attempt handles an expired access token. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
let refreshing: Promise<boolean> | undefined;
async function send(path: string, method: string, data?: unknown) {
  const response = await fetch('/api' + path, {
    method,
    credentials: 'same-origin',
    headers: data === undefined ? {} : { 'Content-Type': 'application/json' },
    ...(data === undefined ? {} : { body: JSON.stringify(data) }),
  });
  return response;
}
export async function api<T>(path: string, method = 'GET', data?: unknown): Promise<T> {
  let response = await send(path, method, data);
  if (response.status === 401 && !path.startsWith('/auth/')) {
    refreshing ??= send('/auth/refresh', 'POST', {})
      .then((r) => r.ok)
      .finally(() => {
        refreshing = undefined;
      });
    if (await refreshing) response = await send(path, method, data);
  }
  const result = (await response.json()) as { error?: { message?: string } };
  if (!response.ok) throw new ApiError(result.error?.message ?? 'Request failed.', response.status);
  return result as T;
}
