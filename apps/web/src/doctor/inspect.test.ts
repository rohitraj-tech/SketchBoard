import { describe, expect, it } from 'vitest';
import { fixtures } from './fixtures';
import { inspect } from './inspect';
import { routeAround } from './routing';
import { segmentBox } from './geometry';
import { sampleScene } from '../engine/scene';
import { initialBoard } from '../history';
import { documentJson, parseFile } from '../safe/format';

describe('annotated diagram fixtures', () => {
  for (const fixture of fixtures)
    it(fixture.name, () => {
      const original = JSON.stringify(fixture.scene);
      expect(
        inspect(fixture.scene, fixture.semantic)
          .map((i) => i.id)
          .sort(),
      ).toEqual([...fixture.expected].sort());
      expect(JSON.stringify(fixture.scene)).toBe(original);
    });
  it('measures labeled issue-level precision and recall transparently', () => {
    let tp = 0,
      fp = 0,
      fn = 0;
    for (const f of fixtures) {
      const actual = new Set(inspect(f.scene, f.semantic).map((i) => i.id)),
        expected = new Set(f.expected);
      for (const id of actual)
        if (expected.has(id)) tp++;
        else fp++;
      for (const id of expected) if (!actual.has(id)) fn++;
    }
    const precision = tp / (tp + fp),
      recall = tp / (tp + fn);
    console.info(
      'Diagram Doctor labeled fixture results',
      JSON.stringify({ tp, fp, fn, precision, recall, fixtures: fixtures.length }),
    );
    expect(precision).toBeGreaterThanOrEqual(0.9);
    expect(recall).toBeGreaterThanOrEqual(0.9);
  });
  it('supports custom rules without changing the input', () =>
    expect(
      inspect(sampleScene, false, [
        () => [
          {
            id: 'custom',
            rule: 'custom',
            elements: [],
            explanation: 'Custom',
            suggestion: 'Review',
          },
        ],
      ])[0]?.id,
    ).toBe('custom'));
});
it('returns a collision-free bounded detour or no unsafe suggestion', () => {
  const obstacle = { left: 80, right: 120, top: -20, bottom: 20 };
  const route = routeAround({ x: 0, y: 0 }, { x: 200, y: 0 }, [obstacle]);
  expect(route).not.toBeNull();
  const path = [{ x: 0, y: 0 }, ...route!, { x: 200, y: 0 }];
  for (let i = 1; i < path.length; i++)
    expect(segmentBox(path[i - 1]!, path[i]!, obstacle)).toBe(false);
  expect(
    routeAround({ x: 0, y: 0 }, { x: 200, y: 0 }, [{ left: -10, right: 10, top: -10, bottom: 10 }]),
  ).toBeNull();
});

it('preserves an approved routed connector through a portable document round trip', () => {
  const fixture = fixtures.find((item) => item.name === 'bound connector hits unrelated node')!;
  const issue = inspect(fixture.scene, false).find((item) => item.rule === 'crossing')!;
  expect(issue.corrected).toBeDefined();
  const board = { ...initialBoard, scene: issue.corrected! };
  expect(parseFile(documentJson(board))[0]?.board.scene).toEqual(board.scene);
  expect(inspect(board.scene, false).some((item) => item.rule === 'crossing')).toBe(false);
});
