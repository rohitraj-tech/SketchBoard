import { expect, it } from 'vitest';
import { SpatialHash } from './spatial';

it('handles grid coordinates beyond JavaScript safe integer precision without looping', () => {
  const index = new SpatialHash<string>(128);
  const huge = 2e18;
  const point = { left: huge, right: huge, top: huge, bottom: huge };
  index.insert('distant', point);
  index.insert('near', { left: 0, right: 1, top: 0, bottom: 1 });
  expect(index.query(point).has('distant')).toBe(true);
  expect(index.query({ left: 0, right: 2, top: 0, bottom: 2 }).has('near')).toBe(true);
  expect(index.query({ left: 0, right: 2, top: 0, bottom: 2 }).has('distant')).toBe(false);
});
