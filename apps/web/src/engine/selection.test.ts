import { describe, it, expect } from 'vitest';
import { pick, segmentDistance, selectionBox } from './picking';
import { identity, mapPoint, translation } from './affine';
import { bindArrow, transform, gestureMatrix, resolve, copies } from './edits';
import type { Shape, Scene } from './scene';

const start = { x: -20, y: -20 },
  end = { x: 20, y: 20 };
const rect: Shape = { kind: 'rectangle', id: 'box', start, end };
const oval: Shape = { ...rect, kind: 'ellipse', id: 'oval' };
const scene = (...elements: Shape[]): Scene => ({ version: 1, elements });
describe('selection geometry', () => {
  it('selects the first segment of an imported path whose samples omit its start', () => {
    const stroke: Shape = {
      id: 'stroke',
      kind: 'pencil',
      start: { x: 0, y: 0 },
      end: { x: 200, y: 0 },
      points: [
        { x: 100, y: 0 },
        { x: 200, y: 0 },
      ],
    };
    expect(selectionBox([stroke])).toEqual({ left: 0, top: 0, right: 200, bottom: 0 });
    expect(pick(scene(stroke), { x: 50, y: 0 }, 0)?.id).toBe('stroke');
    const background: Shape = { ...rect, end: { x: 150, y: 20 } };
    expect(
      pick(scene(background, { ...stroke, kind: 'eraser' }), { x: 50, y: 0 }, 0),
    ).toBeUndefined();
  });
  it('moves transformed arrows in world coordinates and resolves anchors in arrow-local coordinates', () => {
    const arrow: Shape = {
      id: 'rotated-arrow',
      kind: 'arrow',
      start: { x: 0, y: 0 },
      end: { x: 10, y: 0 },
      route: [{ x: 5, y: 3 }],
      matrix: [0, 1, -1, 0, 100, 50],
    };
    const moved = transform(scene(arrow), new Set([arrow.id]), translation(20, 0)).elements[0]!;
    expect(mapPoint(moved.matrix!, moved.start)).toEqual({ x: 120, y: 50 });
    expect(mapPoint(moved.matrix!, moved.end)).toEqual({ x: 120, y: 60 });
    if (moved.kind !== 'arrow' || !moved.route) throw Error('Expected routed arrow');
    expect(mapPoint(moved.matrix!, moved.route[0]!)).toEqual({ x: 117, y: 55 });
    const attached: Shape = { ...arrow, anchors: { start: { id: 'box', local: { x: 0, y: 0 } } } };
    const resolved = resolve([rect, attached]).elements[1]!;
    expect(mapPoint(resolved.matrix!, resolved.start)).toEqual({ x: 0, y: 0 });
  });
  it('returns the last painted hit after a shape-specific test', () => {
    const overlap = scene(rect, oval);
    expect(pick(overlap, { x: 0, y: 0 }, 0)?.id).toBe('oval');
    expect(pick(overlap, { x: 19, y: 19 }, 0)?.id).toBe('box');
    expect(pick(scene({ ...rect, kind: 'diamond' }), { x: 15, y: 15 }, 0)).toBeUndefined();
  });
  it('projects onto finite segments, including a point segment and a thin transformed line', () => {
    expect(segmentDistance({ x: 3, y: 4 }, { x: 0, y: 0 }, { x: 0, y: 0 })).toBe(5);
    expect(segmentDistance({ x: 11, y: 0 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBe(1);
    const line: Shape = {
      ...rect,
      kind: 'line',
      start: { x: 0, y: 0 },
      end: { x: 10, y: 0 },
      matrix: [50, 0, 0, 1, 0, 0],
    };
    expect(pick(scene(line), { x: 250, y: 1 }, 2)).toBeDefined();
    expect(pick(scene(line), { x: 250, y: 10 }, 2)).toBeUndefined();
  });
  it('drags from a snapshot and keeps the opposite corner fixed across a resize flip', () => {
    const source = scene(rect);
    const ids = new Set(['box']);
    const moved = transform(source, ids, translation(30, -5));
    expect(selectionBox(moved.elements)?.left).toBe(10);
    expect(source.elements[0]).toBe(rect);
    expect(rect.matrix).toBeUndefined();
    const box = selectionBox([rect])!;
    const resize = gestureMatrix(box, 2, end, { x: -21, y: -25 });
    expect(mapPoint(resize, start)).toEqual(start);
    expect(mapPoint(resize, end)).toEqual({ x: -24, y: -25 });
  });
  it('rotates around the selected center and hit tests transformed geometry', () => {
    const shape: Shape = { ...rect, start: { x: -40, y: -5 }, end: { x: 40, y: 5 } };
    const m = gestureMatrix(selectionBox([shape])!, 'rotate', { x: 0, y: -20 }, { x: 20, y: 0 });
    const rotated = transform(scene(shape), new Set(['box']), m);
    expect(pick(rotated, { x: 0, y: 30 }, 1)?.id).toBe('box');
    expect(pick(rotated, { x: 30, y: 0 }, 1)).toBeUndefined();
  });
});
it('follows bound targets, detaches on delete, and remaps bindings when duplicated', () => {
  const arrow = bindArrow(scene(rect), {
    id: 'arrow',
    kind: 'arrow',
    start: { x: 15, y: 0 },
    end: { x: 100, y: 0 },
  });
  expect(arrow.anchors?.start?.id).toBe('box');
  const moved = transform(scene(rect, arrow), new Set(['box']), translation(10, 5));
  const link = moved.elements[1]!;
  expect(link.start).toEqual({ x: 25, y: 5 });
  expect(link.end).toEqual(arrow.end);
  const detached = resolve([link]).elements[0]!;
  expect(detached.start).toEqual(link.start);
  expect(detached.anchors?.start).toBeUndefined();
  const [boxCopy, linkCopy] = copies(moved.elements, 16);
  expect(boxCopy?.id).not.toBe('box');
  expect(linkCopy?.anchors?.start?.id).toBe(boxCopy?.id);
  expect(linkCopy?.start).toEqual({ x: 41, y: 21 });
  expect(mapPoint(boxCopy?.matrix ?? identity, start)).toEqual({ x: 6, y: 1 });
});
