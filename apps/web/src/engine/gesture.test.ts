import { expect, it } from 'vitest';
import { beginGesture, arrowWings } from './gesture';
import { defaultInk } from './scene';

const options = { ink: defaultInk, text: '  launch  ' };
const start = { x: 3, y: 2 };
it('keeps reverse world endpoints and ignores degenerate geometry', () => {
  for (const kind of ['rectangle', 'ellipse', 'diamond', 'line', 'arrow'] as const) {
    const gesture = beginGesture(kind, start, options);
    expect(gesture.finish()).toBeNull();
    gesture.move({ x: -7, y: 2 });
    expect(Boolean(gesture.finish())).toBe(kind === 'line' || kind === 'arrow');
    gesture.move({ x: -7, y: -12 });
    expect(gesture.finish()).toMatchObject({
      kind,
      start,
      end: { x: -7, y: -12 },
      style: defaultInk,
    });
  }
});
it('bounds arrow wings on very short shafts in every quadrant', () => {
  expect(arrowWings(start, start, 10)).toEqual([]);
  for (const x of [-1, 1])
    for (const y of [-1, 1]) {
      const tip = { x, y };
      const wings = arrowWings({ x: 0, y: 0 }, tip, 10);
      expect(wings).toHaveLength(2);
      for (const wing of wings) {
        expect(Math.hypot(wing.x - x, wing.y - y)).toBeCloseTo(Math.hypot(x, y) / 2);
        expect((wing.x - x) * x + (wing.y - y) * y).toBeLessThan(0);
      }
    }
});
it('retains path turns and skips repeated samples, including the release position', () => {
  const path = beginGesture('pencil', start, options);
  const bend = { x: -6, y: 8 };
  path.move(bend);
  path.move(bend);
  path.move(start);
  expect(path.finish()).toMatchObject({ points: [start, bend, start] });
});
it('places trimmed text at release and rejects a blank label', () => {
  const text = beginGesture('text', start, options);
  text.move({ x: -2, y: -5 });
  expect(text.finish()).toMatchObject({ kind: 'text', text: 'launch', end: { x: -2, y: -5 } });
  expect(beginGesture('text', start, { ...options, text: ' ' }).finish()).toBeNull();
});
