# Diagram Doctor

Diagram Doctor runs deterministic rules locally; it does not use an AI service. Select **Inspect diagram** to examine a snapshot. Select an issue to see its explanation, highlighted elements and a before preview. When a safe suggestion is available, an after preview and **Apply correction** are shown. Applying is explicit and enters document history; use Undo to reverse it. **Ignore issue** hides it until the next inspection. A changed document makes the snapshot stale, so inspect again before applying a suggestion. Viewer access and pending collaborative operations disable applying corrections.

Enable **Semantic diagram mode** for disconnected-node and missing-label checks. The checkbox takes effect on **Inspect again**. The mode assumes rectangles, ellipses and diamonds are diagram nodes and that labels start inside their bounding boxes; ordinary drawings need not satisfy either assumption.

## Rules and limitations

- Explicit arrow bindings to missing targets or displaced anchors are reported. Free arrows are deliberately ignored. A displaced endpoint can be returned to its existing anchor; a missing target is rebound only when exactly one node contains the endpoint.
- Substantial partial overlaps are presented as possible issues, never definitive mistakes. Grouped nodes, contained nodes, transparent nodes, edge contact and small overlaps are excluded. Ungrouped intentional overlaps remain ambiguous; ignore them. The check uses axis-aligned bounding boxes, so rotated or curved shapes may also produce false positives. Moving a node with a text label is not suggested.
- Only arrows with two bound node endpoints are checked for crossing unrelated node bounding boxes. Arrows that intentionally cross objects may be ignored. The router uses a 24-world-unit four-direction grid, eight units of obstacle clearance, a 20-cell search margin and at most 12,000 visited grid points. It offers no automatic fix when endpoint clearance, search bounds or the 512-waypoint limit prevent a verified path. Source and destination nodes are excluded from obstacles to allow attached endpoints. Routes are approximate, use axis-aligned bounding boxes, and are not globally optimal in continuous space. Inspect the preview before applying.
- Disconnected means zero neighbors in the undirected graph of bound node-to-node arrows. Isolated clusters are not diagnosed. Semantic labels are detected by text insertion point, not text recognition or meaning; labels outside a node are not associated.

Inspection builds ID maps, adjacency sets and a spatial hash. Normal work is proportional to nodes, connectors and spatial candidates; dense overlap can still be quadratic. Routing uses bounded A* with a binary heap and obstacle checks against spatial buckets. Large boxes fall back to a bounded-memory scan. The rules are independently composable through the exported rule interface.

Routed arrows store intermediate points in the arrow's local coordinates. Canvas rendering, picking, SVG export, local validation and collaboration validation understand them. Moving an attached endpoint clears the old route because its obstacle clearance is no longer guaranteed. Collaborative corrections use the existing per-element validated operations; a correction affecting several elements is not an atomic multi-element collaboration transaction.

## Measurement

The annotated, synthetic fixture set in `apps/web/src/doctor/fixtures.ts` is checked by `inspect.test.ts`. The local run found 9 true positives, 0 false positives and 0 false negatives across 16 fixtures: issue-level precision 100% and recall 100% on this set only. The fixtures are small and authored alongside the rules; these results do not establish real-world precision or recall. Expand and independently label a representative dataset before drawing broader conclusions.

Median manual correction time and the target of a 30% reduction: **TBD**. No user study was conducted. A valid study requires real participants, representative tasks, a baseline without Diagram Doctor, a comparable assisted condition, and recorded completion times; report sample size, medians and limitations without inventing participants or timings.
