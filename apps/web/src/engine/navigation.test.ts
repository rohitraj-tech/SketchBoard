import { it, expect } from 'vitest';
import { fitCamera, panBy, zoomAt } from './navigation';
import { snapMove } from './snapping';
it('keeps the cursor world point fixed across repeated zoom and pan', () => {
  const view = panBy({ scale: 1, pan: { x: 14, y: -40 } }, -80, 33),
    anchor = { x: -80, y: 30 };
  const next = zoomAt(view, 3.5, anchor);
  expect((anchor.x - next.pan.x) / next.scale).toBeCloseTo((anchor.x - view.pan.x) / view.scale);
  expect((anchor.y - next.pan.y) / next.scale).toBeCloseTo((anchor.y - view.pan.y) / view.scale);
  expect(zoomAt(next, 1, anchor)).toEqual(view);
});
it('fits an off-origin drawing and aligns nearby moving edges before falling back to the grid', () => {
  const box = { left: -200, right: -100, top: 80, bottom: 160 };
  const fit = fitCamera(box, 248, 248);
  expect(fit).toEqual({ scale: 2, pan: { x: 300, y: -240 } });
  const result = snapMove(
    box,
    { x: 6, y: 22 },
    [{ left: -93, right: 5, top: 300, bottom: 340 }],
    2,
  );
  expect(result.guides.x).toBe(-93);
  expect(result.offset.x).toBe(7);
  expect((box.top + result.offset.y) % 18).toBe(0);
});
