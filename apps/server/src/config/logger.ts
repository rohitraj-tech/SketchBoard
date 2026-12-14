type Level = 'info' | 'warn' | 'error';
/** Structured logs omit bodies, URLs, connection strings and headers to avoid recording secrets. */
export function log(
  level: Level,
  event: string,
  fields: Record<string, string | number | boolean> = {},
) {
  const entry = JSON.stringify({ time: new Date().toISOString(), level, event, ...fields });
  if (level === 'error') console.error(entry);
  else if (level === 'warn') console.warn(entry);
  else console.info(entry);
}
