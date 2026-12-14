# Drawing engine

The engine in `apps/web/src/engine` stores serializable shapes with stable IDs, local geometry, optional affine matrices, styles and arrow anchors. It uses the browser Canvas 2D API without a third-party drawing engine. Rendering, scene operations, input, geometry, selection and navigation are separate modules.

Pointer capture owns one gesture until release or cancellation; temporary previews do not enter document history. World coordinates are mapped to CSS pixels by zoom and origin, then to backing pixels by device pixel ratio. Inverse transforms map input back to world coordinates. A requestAnimationFrame scheduler coalesces dirty frames. Hit testing checks geometry and chooses the topmost match; transforms preserve scene snapshots and resolve bound arrow endpoints.

ScaleCanvas indexes conservative paint bounds, restores z-order before rendering and temporarily reduces backing resolution for large active gestures. Export uses full fidelity. See [performance](PERFORMANCE.md) for measured behavior and limitations. Geometry, transformations, canvas interaction and pixel equivalence are tested with Vitest and Playwright.
