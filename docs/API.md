# Backend API

The server binds the configured `PORT` after MongoDB connects. All responses include a server-generated `X-Request-Id`. Operational routes do not require authentication and do not expose board content.

| Method and path | Result                                                              |
| --------------- | ------------------------------------------------------------------- |
| `GET /health`   | 200 when the process is alive. This remains independent of MongoDB. |
| `GET /ready`    | 200 when MongoDB is connected; 503 otherwise.                       |

Errors use `{ "error": { "code": "...", "message": "...", "requestId": "..." } }`. Unknown paths return 404. JSON parsing rejects malformed bodies, compressed bodies and payloads above 1 MiB with 400, 415 and 413 respectively. Unknown internal failures return a generic 500. Logs are newline-delimited JSON with request ID, method, status and elapsed time. They intentionally omit paths, query strings, headers, bodies and connection URIs.

No board, membership or user data endpoints are exposed yet. Authentication and authorization must be implemented before connecting public routes to the membership-scoped repository. Internal board listing validates the authenticated user ID, accepts an optional membership-ID cursor and a page size of 1–100 (default 20), sorts newest membership first and projects metadata without scenes.
