# Engineering audit bug report

The entries below describe confirmed code paths and their regression checks. The audit is not a guarantee that every vulnerability or defect has been found.

## High — Spatial hash can hang on very large transformed coordinates

- **Root cause:** finite, valid coordinates and affine matrices can produce cell indices beyond JavaScript's safe integer range. At that magnitude, incrementing a loop counter may leave it unchanged forever.
- **Affected:** `apps/web/src/engine/spatial.ts`, used by ScaleCanvas and Diagram Doctor.
- **Reproduce:** insert or query a point near `(2e18, 2e18)` in a 128-unit hash; such world coordinates can result from valid large local coordinates multiplied by a transform.
- **Fix:** use the bounded scan fallback whenever a cell index is not a safe integer; retain the large-area fallback.
- **Evidence:** `apps/web/src/engine/spatial.test.ts` exercises insertion, large-coordinate query and an ordinary query. It passed in the 74-test Vitest run.

## Medium — Imported stroke cannot be selected along its initial segment

- **Root cause:** the renderer begins a stroke at `start`, but picking used only the sampled points for bounds and its first segment. Valid imported samples need not repeat `start`.
- **Affected:** `apps/web/src/engine/picking.ts` and the duplicate culling workaround in `scalecanvas.ts`.
- **Reproduce:** import a pencil starting at `(0,0)` with samples `(100,0)` and `(200,0)`, then select near `(50,0)`; an eraser with the same geometry also failed to block hits there.
- **Fix:** include `start` in bounds and test the first segment from `start`; culling now reuses the corrected geometry.
- **Evidence:** the selection geometry regression checks both pencil selection and eraser hit blocking; it passed in Vitest.

## Medium — Transformed arrow moves and bindings use incompatible coordinates

- **Root cause:** transforms and resolved anchors were assigned as if arrow coordinates were world coordinates, even though imported arrows can carry their own affine matrix.
- **Affected:** `apps/web/src/engine/edits.ts`.
- **Reproduce:** move an arrow with a rotated matrix, or resolve an attached endpoint on an arrow with a non-identity matrix; the visible endpoint moves to the wrong world location.
- **Fix:** conjugate world gestures into the arrow's local coordinates and map resolved world anchor positions back to arrow-local space. Preserve routed waypoints and normal anchor detachment.
- **Evidence:** `selection.test.ts` checks translated world endpoints, a routed waypoint and an attached endpoint; existing selection and binding tests also passed in Vitest.

## Low — Departed collaborator cursor remains in memory

- **Root cause:** presence updates hid departed cursors in the UI but retained them in client state, allowing a stale position to reappear on rejoin and state to grow as participants leave.
- **Affected:** `apps/web/src/collaboration/connection.ts`.
- **Reproduce:** receive a cursor update, disconnect that participant, then reconnect them before a new cursor update.
- **Fix:** prune cursor entries against each authoritative presence list.
- **Evidence:** the two-browser `apps/web/tests/realtime.spec.ts` test passed, including cursor removal after disconnect and no stale cursor after rejoin.

## High — Vulnerable validation dependency

- **Root cause:** Zod 3.25.76 is affected by [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5), involving memory exhaustion while validating oversized constrained collections.
- **Affected:** both web and server package manifests and `package-lock.json`.
- **Reproduce:** `npm audit --omit=dev` before the upgrade reported one high-severity Zod advisory. This audit did not demonstrate an end-to-end exploit against the application's existing payload limits.
- **Fix:** upgrade both workspaces to patched Zod 4.6.7 and preserve existing validation tests and request-size limits.
- **Evidence:** `npm audit --omit=dev` reported zero vulnerabilities after the upgrade; the 74-test Vitest/Supertest suite passed, including validation, authentication and portable backup fixtures.
