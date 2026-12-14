import type { Point } from './geometry';
import type { Matrix } from './affine';

export interface InkStyle {
  stroke: string;
  fill: string;
  opacity: number;
  width: number;
}
export const defaultInk: InkStyle = { stroke: '#644798', fill: '#b5a2ed', opacity: 1, width: 2 };
type Geometry =
  | { kind: 'rectangle' | 'ellipse' | 'diamond' | 'line' }
  | { kind: 'arrow'; route?: readonly Point[] }
  | { kind: 'text'; text: string }
  | { kind: 'pencil' | 'eraser'; points: readonly Point[] };
export type ShapeKind = Geometry['kind'];

/** Store geometry, not raster pixels: zoom, serialization and undo can replay the same document at any resolution. */
export type Draft = Geometry & {
  readonly style?: InkStyle;
  readonly start: Point;
  readonly end: Point;
};
/** Anchors are stored in the target's original coordinate system, independent of its current transform. */
export interface Anchor {
  id: string;
  local: Point;
}
export type Shape = Draft & {
  readonly id: string;
  matrix?: Matrix;
  group?: string;
  anchors?: { start?: Anchor; end?: Anchor };
};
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
