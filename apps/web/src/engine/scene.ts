import type { Point } from './geometry';

export type ShapeKind = 'rectangle' | 'ellipse' | 'line';

/** Store geometry, not raster pixels: zoom, serialization and undo can replay the same document at any resolution. */
export interface Shape {
  readonly id: string;
  readonly kind: ShapeKind;
  readonly start: Point;
  readonly end: Point;
}
export interface Scene {
  readonly version: 1;
  readonly elements: readonly Shape[];
}
export const emptyScene: Scene = { version: 1, elements: [] };

/** Allocate identity once on commit, independent of rendering order and undo/redo. */
export function appendShape(scene: Scene, shape: Shape): Scene {
  if (scene.elements.some((element) => element.id === shape.id))
    throw new Error('Duplicate scene element ID: ' + shape.id);
  return { ...scene, elements: [...scene.elements, shape] };
}

/** A reproducible fixture centred on world (0,0), with permanent IDs for document round trips. */
export const sampleScene: Scene = {
  version: 1,
  elements: [
    { id: 'sample-box', kind: 'rectangle', start: { x: -105, y: -30 }, end: { x: -45, y: 30 } },
    { id: 'sample-link', kind: 'line', start: { x: -45, y: 0 }, end: { x: 45, y: 0 } },
    { id: 'sample-oval', kind: 'ellipse', start: { x: 45, y: -30 }, end: { x: 105, y: 30 } },
  ],
};
