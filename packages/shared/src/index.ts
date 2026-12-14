/** The stable response contract used by uptime checks and future monitoring clients. */
export interface HealthStatus {
  status: 'ok';
  service: 'sketchboard-server';
  timestamp: string;
}
