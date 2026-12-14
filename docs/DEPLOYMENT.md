# Deployment preparation

No service is deployed by these instructions. Choose an account, plan, region and network policy, and review cost and current provider documentation before provisioning. The current server must run as **one instance** because Socket.IO presence and broadcasts use in-process rooms. Plan independent monitoring, incident response, database backups and recovery exercises before production traffic.

## Candidate hosting and limitations

Render web services support WebSockets and one public HTTP port. Its [free service](https://render.com/docs/free) is intended for previews, not production: it spins down after 15 minutes without incoming HTTP or WebSocket messages, can take about a minute to wake, may restart, has an ephemeral filesystem and is subject to usage limits. A paid web-service plan avoids free-tier idle spin-down; review current pricing before choosing it. [Render WebSocket documentation](https://render.com/docs/websocket) notes that deploys and instance replacement disconnect sockets. The client reconnects and resynchronizes.

MongoDB Atlas [free clusters](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/) are an economical evaluation option with a 0.5 GB storage limit, throughput and transfer limits, and idle pause behavior. Atlas documents [optional paid backup availability](https://www.mongodb.com/docs/atlas/backup/cloud-backup/free-cluster-backup/) as a limited private preview. Verify current availability and costs, and arrange tested backups independently. Use a replica set that supports transactions; verify the selected cluster and network policy before deploying. Free plans and their limits can change.

## Build and configure

1. Provision a private MongoDB replica set, a database user with only the required permissions and a controlled network path. Never commit connection strings or credentials.
2. Install Node 24 and dependencies with `npm ci`, then run `npm run build`. This creates `apps/web/dist` and `apps/server/dist`.
3. Set `NODE_ENV=production`, `PORT` (provided by the host), `MONGODB_URI`, a private random `JWT_SECRET` of at least 32 characters, and `FRONTEND_ORIGIN` equal to the exact public HTTPS origin. Set `TRUST_PROXY_HOPS` only after verifying the proxy chain and forwarded-header sanitization. Its default is zero.
4. Before accepting traffic, run `node apps/server/dist/config/createIndexes.js` with suitable database privileges. Index creation can fail on existing duplicate data and does not drop old indexes.
5. Start with `npm start` from the repository root. The server binds the configured port, serves the built frontend at `/`, and handles `/api`, `/health`, `/ready` and `/socket.io` on the same origin. Configure HTTPS termination and WebSocket upgrade forwarding at any reverse proxy. Do not use Vite's development server as a production server.
6. Confirm `/health` returns 200 and `/ready` returns 200 only when MongoDB is connected. Verify secure cookie delivery, registration, a shared-board WebSocket connection, reconnect after interruption and backups. Keep credentials out of logs and test reports.

For Render, use the repository root, Node 24, build command `npm ci && npm run build`, start command `npm start`, and `/health` for liveness. Set secrets through the provider's private environment settings. Index setup needs a separately authorized deployment step with database access; free Render services do not offer one-off jobs or shell access. If connecting to Atlas from a service without fixed egress IPs, do not assume a narrow IP allowlist will work; choose a suitable network arrangement and enforce strong authentication. This is a deployment recipe, not a claim that Render or Atlas was provisioned or tested for this repository.

`/health` is process liveness and does not prove database readiness; monitor `/ready` separately. In-memory rate limits are per process and reset on restart. Behind a proxy, an incorrect trust setting can group clients or allow spoofed IPs, so enforce client-aware limits at a verified edge. Secure, HTTP-only, SameSite=Strict cookies and exact-origin checks require the frontend and API to share the configured HTTPS origin. Accepted operations are retained without compaction and shared multi-element edits are not atomic. See [security](SECURITY.md) and [collaboration](REALTIME_COLLABORATION.md).
