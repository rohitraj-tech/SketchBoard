import { describe, expect, it, vi } from 'vitest';
import { bounds } from './geometry';
import { worldToScreen, screenToWorld } from './viewport';
import { appendShape, sampleScene, emptyScene } from './scene';
import { scheduler } from './render';

describe('coordinate systems', () => {
  it('translates after scaling and inverts the transform at fractional zoom', () => {
    const point = { x: -12, y: 32 };
    const view = { origin: { x: 200, y: 100 }, zoom: 1.25 };
    expect(worldToScreen(point, view)).toEqual({ x: 185, y: 140 });
    expect(screenToWorld({ x: 185, y: 140 }, view)).toEqual(point);
  });
  it('normalizes reverse drags without changing the original endpoints', () => {
    expect(bounds({ x: 10, y: -20 }, { x: -30, y: -40 })).toEqual({
      left: -30,
      top: -40,
      width: 40,
      height: 20,
    });
  });
});
it('preserves snapshot order and IDs through JSON and rejects duplicate insertions', () => {
  const [first] = sampleScene.elements;
  if (!first) throw Error('Missing seed');
  const next = appendShape(emptyScene, first);
  expect(emptyScene.elements).toHaveLength(0);
  expect(JSON.parse(JSON.stringify(next))).toEqual({ version: 1, elements: [first] });
  expect(() => appendShape(next, first)).toThrow('Duplicate');
});
it('coalesces dirty frames, goes idle after paint and cancels pending work on teardown', () => {
  const request = vi.fn<typeof requestAnimationFrame>().mockReturnValue(1);
  const cancel = vi.fn();
  const paint = vi.fn();
  const frames = scheduler(paint, request, cancel);
  frames.dirty();
  frames.dirty();
  expect(request).toHaveBeenCalledTimes(1);
  request.mock.calls[0]?.[0](0);
  expect(paint).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledTimes(1);
  frames.dirty();
  frames.dispose();
  expect(cancel).toHaveBeenCalledWith(1);
});
