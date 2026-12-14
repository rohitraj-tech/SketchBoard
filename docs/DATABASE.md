# Database architecture

The backend uses one MongoDB database via Mongoose. Set `MONGODB_URI` privately. The example URI targets an unauthenticated local development database and is not a production configuration. Startup connects before listening. `GET /ready` reflects connection state and `GET /health` remains a process liveness probe. A replica set is required for multi-document transactions.

## Collections and indexes

- **Users** hold a normalized email and display name. Unique email supports account lookup and prevents case variants.
- **Boards** hold owner ID, title, current scene and revision counter. The owner and descending ID index supports owner pagination.
- **Memberships** hold a board, user and role. A unique board/user index prevents duplicate memberships. User and descending membership ID support stable keyset listing.
- **Board revisions** hold immutable scene snapshots, a board sequence and creator. The unique board/descending sequence index supports ordered history.
- **Accepted operations** hold a board, client operation ID, sequence, actor and payload. Unique board/operation ID prevents replay. Unique board/sequence ensures ordered replay.

Scene and operation payloads are stored as mixed data for future protocol versions. They must be validated against versioned shared schemas and bounded below MongoDB's document size limit before any future write endpoint accepts them. The HTTP JSON parser currently caps input at 1 MiB.

## Atomic collaboration persistence

Future collaboration handlers must authenticate the actor, authorize membership and validate the operation first. In **one MongoDB transaction**, check the board's expected revision with a conditional update, apply the operation to the scene, insert the accepted operation with its unique client ID and sequence, and insert any required revision snapshot. Commit before acknowledging or broadcasting success. A failed transaction must not advance the scene or sequence. Handle duplicate operation IDs idempotently by returning the original accepted result, and retry transient transaction errors using the driver's transaction protocol. Concurrent clients must not overwrite each other's updates. Snapshot retention and storage limits must be established before enabling collaboration writes.

Socket.IO element writes update the board scene and revision and insert the accepted operation in one transaction. Broadcast follows the commit. Current concurrency and retention limits are documented in [REALTIME_COLLABORATION.md](REALTIME_COLLABORATION.md); account sessions and board membership authorization are described in [SECURITY.md](SECURITY.md).

## Index management

Automatic index creation is disabled on application connections. After provisioning the database and before serving traffic, run `npm run db:index --workspace @sketchboard/server` with a suitably privileged deployment identity. It creates declared indexes and fails if existing data violates a unique constraint. Review indexes and plan migrations before changing them in production. This command does not drop undeclared indexes.

On SIGINT or SIGTERM the server stops accepting new HTTP requests, waits for active requests to finish, then closes MongoDB. A ten-second deadline terminates a stuck shutdown. Connection URIs and raw errors are not logged.

For a production installation without development dependencies, build first and run `node apps/server/dist/config/createIndexes.js` instead of the TypeScript development command. The integration suite provisions an isolated local replica set via `mongodb-memory-server`; its first run needs a compatible MongoDB binary available in its cache or permission to download one.
