import { describe, expect, it } from 'vitest';
import { operationSchema } from '../src/realtime/schema.js';
const valid = {
  operationId: 'c98e89fa-3f65-418d-859e-4a7f2b0dc213',
  boardId: '0123456789abcdef01234567',
  elementId: 'shape-1',
  expectedVersion: 0,
  kind: 'put',
  element: { id: 'shape-1', kind: 'rectangle', start: { x: 0, y: 0 }, end: { x: 10, y: 10 } },
};
describe('collaboration payload validation', () => {
  it('accepts a well-formed versioned element operation', () =>
    expect(operationSchema.safeParse(valid).success).toBe(true));
  it('rejects unversioned, mismatched, dangerous, and non-finite operations', () => {
    for (const operation of [
      { ...valid, expectedVersion: -1 },
      { ...valid, elementId: 'different' },
      { ...valid, elementId: '__proto__' },
      { ...valid, element: { ...valid.element, matrix: [1, 0, 0, 0, 0, 0] } },
      { ...valid, element: { ...valid.element, matrix: [1e300, 0, 0, 1, 0, 0] } },
      {
        ...valid,
        element: {
          ...valid.element,
          style: { stroke: '#1234567', fill: '#000000', opacity: 1, width: 2 },
        },
      },
      { ...valid, kind: 'delete' },
      { ...valid, untrusted: true },
    ])
      expect(operationSchema.safeParse(operation).success).toBe(false);
  });
});
