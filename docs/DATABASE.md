# Database architecture

The backend uses one MongoDB database via Mongoose. Set `MONGODB_URI` privately. The example URI targets an unauthenticated local development database and is not a production configuration. Startup connects before listening. `GET /ready` reflects connection state and `GET /health` remains a process liveness probe. A replica set is required for multi-document transactions.

## Collections and indexes

- **Users** hold a normalized email and display name. Unique email supports account lookup and prevents case variants.
- **Boards** hold owner ID, title, current scene and revision counter. The owner and descending ID index supports owner pagination.
- **Memberships** hold a board, user and role. A unique board/user index prevents duplicate memberships. User and descending membership ID support stable keyset listing.
- **Board revisions** hold immutable scene snapshots, a board sequence and creator. The unique board/descending sequence index supports ordered history.
- **Accepted operations** hold a board, client operation ID, sequence, actor and payload. Unique board/operation ID prevents replay. Unique board/sequence ensures ordered replay.

Scene and operation payloads are stored as mixed data. Socket operations are validated against the current schema, and the HTTP JSON parser caps input at 1 MiB. MongoDB's document size limit still constrains a whole board; the per-element limits do not guarantee that every possible scene fits.

## Atomic collaboration persistence

Collaboration authenticates the actor, authorizes membership and validates each operation. In **one MongoDB transaction**, it checks the expected element version, updates the board scene and sequence, and records the accepted operation. The transaction commits before acknowledgement and broadcast. Duplicate operation IDs return the original accepted result when actor and payload match. The `BoardRevision` model exists but these collaboration writes do not create a revision snapshot for each operation. Operation retention and compaction remain necessary production work.

Socket.IO element writes update the board scene and revision and insert the accepted operation in one transaction. Broadcast follows the commit. Current concurrency and retention limits are documented in [REALTIME_COLLABORATION.md](REALTIME_COLLABORATION.md); account sessions and board membership authorization are described in [SECURITY.md](SECURITY.md).

## Index management

Automatic index creation is disabled on application connections. After provisioning the database and before serving traffic, run `npm run db:index --workspace @sketchboard/server` with a suitably privileged deployment identity. It creates declared indexes and fails if existing data violates a unique constraint. Review indexes and plan migrations before changing them in production. This command does not drop undeclared indexes.

On SIGINT or SIGTERM the server stops accepting new HTTP requests, waits for active requests to finish, then closes MongoDB. A ten-second deadline terminates a stuck shutdown. Connection URIs and raw errors are not logged.

For a production installation without development dependencies, build first and run `node apps/server/dist/config/createIndexes.js` instead of the TypeScript development command. The integration suite provisions an isolated local replica set via `mongodb-memory-server`; its first run needs a compatible MongoDB binary available in its cache or permission to download one.
