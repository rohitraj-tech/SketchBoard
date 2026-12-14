/** The stable response contract used by uptime checks and future monitoring clients. */
export interface HealthStatus {
  status: 'ok';
  service: 'sketchboard-server';
  timestamp: string;
}

/** Operational readiness reports connection state without exposing infrastructure details. */
export interface ReadinessStatus {
  status: 'ready' | 'unavailable';
  database: 'connected' | 'disconnected';
}

/** Stable client-facing error envelope, correlated with server logs. */
export interface ApiError {
  error: { code: string; message: string; requestId: string };
}

/** Cursor pagination is ordered by membership ID and excludes private scene data. */
export interface BoardPage {
  items: Array<{
    id: string;
    title: string;
    ownerId: string;
    revision: number;
    updatedAt: string;
    role: 'owner' | 'editor' | 'viewer';
  }>;
  nextCursor: string | null;
}
