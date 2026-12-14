# Backend API

Every response includes a server-generated `X-Request-Id`. Errors use `{ "error": { "code": "...", "message": "...", "requestId": "..." } }`. JSON requests are limited to 1 MiB. Mutation requests require `Content-Type: application/json` and the configured frontend Origin.

| Method and path                | Purpose                                                                           |
| ------------------------------ | --------------------------------------------------------------------------------- |
| GET /health                    | Liveness, independent of MongoDB                                                  |
| GET /ready                     | MongoDB readiness                                                                 |
| POST /api/auth/register        | Create account from `email`, `displayName`, `password`                            |
| POST /api/auth/login           | Sign in with `email`, `password`                                                  |
| POST /api/auth/refresh         | Rotate the refresh cookie using an empty JSON object                              |
| POST /api/auth/logout          | Revoke the current session using an empty JSON object                             |
| GET /api/auth/me               | Current user                                                                      |
| GET /api/boards                | Membership-scoped list, optional `limit` (1–100) and `before` cursor              |
| POST /api/boards               | Create an owned board with `title`                                                |
| GET /api/boards/:id            | Read a board as a member                                                          |
| PATCH /api/boards/:id          | Rename with `title` as owner or editor                                            |
| POST /api/boards/:id/duplicate | Duplicate with an empty JSON object as a member                                   |
| POST /api/boards/:id/share     | Owner grants `editor` or `viewer` to an existing account using `email` and `role` |
| DELETE /api/boards/:id         | Owner deletes the board with an empty JSON object                                 |

Authentication and permissions use HTTP-only cookies and server-side session/membership checks. See [SECURITY.md](SECURITY.md) for deployment requirements and [REALTIME_COLLABORATION.md](REALTIME_COLLABORATION.md) for the Socket.IO protocol.
