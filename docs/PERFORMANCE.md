# ScaleCanvas performance

## Reproduce

Run `npm run test:ui -- apps/web/tests/performance.spec.ts --workers=1` with `SKETCHBOARD_BROWSER=chrome` set to use installed Chrome. The test constructs deterministic 500, 2,000 and 5,000 rectangle grids and compares the original full renderer with the indexed renderer on the same 1,000 × 500 backing canvas at DPR 1 and zoom 1. Each path has 20 warmup frames and 100 measured synchronous calls; p95 is the 95th sorted sample. This measures JavaScript and Canvas 2D command submission, not GPU completion, display presentation, whole-app interaction latency or production traffic. Browser timing resolution and machine load affect results.

## Measurements

On Windows, AMD Ryzen 7 4800H, Headless Chrome 159.0.0.0, same browser and machine, the paired run reported:

| Elements | Baseline median / p95 ms | Indexed median / p95 ms | First indexed frame ms | Rectangles painted |
| -------- | ------------------------ | ----------------------- | ---------------------- | ------------------ |
| 500      | 0.6 / 1.0                | 0.1 / 0.2               | 5.3                    | 55 of 500          |
| 2,000    | 2.3 / 3.6                | 0.1 / 0.2               | 4.0                    | 55 of 2,000        |
| 5,000    | 6.2 / 9.7                | 0.1 / 0.2               | 17.9                   | 55 of 5,000        |

The warm-frame p95 targets of 16.7 ms for 500 and 33.3 ms for 5,000 are met in this fixture. Median measured time fell approximately 83%, 96%, and 98%, respectively. Rectangle paint invocations fell 89%, 97.25%, and 98.9%; each rectangle has the same fill and stroke calls in both paths. This meets the 80% reduction target for these fixtures, where at most 11% of elements are visible. The separate pre-optimization run yielded p95 of 2.0, 5.3 and 7.7 ms; variability illustrates why the paired run is used for comparison.

The first-frame values are single observations, not p95. Another run observed 49.3 ms for the initial 500-element frame; cold starts and garbage collection can exceed the warm budget. Frame time while continuously rebuilding indexes during large selection gestures, real-world heterogeneous scenes, low-powered devices, GPU time and end-to-end interaction p95 remain unmeasured. The benchmark does not establish those targets. Adaptive-quality benefit is also unmeasured. Results must not be presented as production-wide guarantees.

## Design and constraints

The existing scheduler coalesces changes into one requested animation frame. Scene snapshots of at least 100 elements use a world-space spatial hash and conservative transformed paint bounds. A query first maps the CSS viewport back into world coordinates and adds an antialiasing guard. Candidate indices are sorted in original scene order before drawing, preserving eraser compositing and z-order. Lines, arrowheads, routed points and transformed stroke widths contribute to bounds. Text always renders to avoid missing glyph overhang or changes after font loading. As a result the displayed visible count is a conservative candidate count, and in full mode it equals total elements, not a precise pixel visibility count. Picking remains independent and unchanged.

An immutable scene snapshot owns its index; replacing the snapshot rebuilds it. Per-element bounds are cached by object identity using weak references, so discarded scene history is not retained by the cache. Index construction costs O(n plus occupied cells), and querying costs O(intersecting cells + candidates + candidates log candidates) for ordering; very large boxes and viewports fall back to bounded-memory scans. Selection previews currently create new snapshots and may rebuild the index on every gesture frame. Dense scenes and scenes containing many text elements may benefit little from culling.

For scenes of at least 2,000 elements, active drawing and selection previews use a temporary 75% backing resolution and composite to the main canvas; on gesture completion, the next frame returns to full device resolution. Selection handles and guides are painted afterwards at full resolution. If the temporary 2D context cannot be created, the renderer uses the full-resolution canvas. The temporary buffer is released on unmount. The original full-fidelity render/export paths remain independent of culling and preview quality. No worker or OffscreenCanvas was added: the measured warm submission times did not justify their compatibility and transfer complexity.

Open **Performance debug** in the editor for total, conservative visible, rendered, CPU frame processing time, index query time, mode and preview quality. Display updates are throttled without React state; query time excludes index construction, while frame time includes it and the selection overlays. The browser pixel comparison exercises transformed shapes, routed arrows, text, erasing, z-order, offscreen strokes and index invalidation. It is not an exhaustive cross-browser visual proof.
