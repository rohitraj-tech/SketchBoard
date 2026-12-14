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

/** Every committed element change is versioned independently and is safe to retry with the same ID. */
export interface BoardOperation {
  operationId: string;
  boardId: string;
  elementId: string;
  expectedVersion: number;
  kind: 'put' | 'delete';
  element?: Record<string, unknown>;
}
export interface CommittedOperation {
  operation: BoardOperation;
  sequence: number;
  elementVersion: number;
}
export interface BoardSnapshot {
  boardId: string;
  sequence: number;
  elements: Record<string, unknown>[];
  versions: Record<string, number>;
  role: 'owner' | 'editor' | 'viewer';
}
export interface Participant {
  id: string;
  name: string;
  color: string;
}
export interface CursorUpdate {
  boardId: string;
  x: number;
  y: number;
  participant?: Participant;
}
export interface ServerToClientEvents {
  'board:snapshot': (data: BoardSnapshot) => void;
  'board:operation': (data: CommittedOperation) => void;
  'board:ack': (data: CommittedOperation) => void;
  'board:conflict': (data: {
    operation: BoardOperation;
    reason: string;
    currentVersion?: number;
  }) => void;
  'presence:update': (data: { boardId: string; participants: Participant[] }) => void;
  'cursor:update': (data: CursorUpdate) => void;
}
export interface ClientToServerEvents {
  'board:join': (data: { boardId: string }) => void;
  'board:leave': (data: { boardId: string }) => void;
  'board:resync': (data: { boardId: string }) => void;
  'board:operation': (data: BoardOperation) => void;
  'cursor:update': (data: CursorUpdate) => void;
}
