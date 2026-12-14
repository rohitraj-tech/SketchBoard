import { expect, it } from 'vitest';
import { reduceHistory, initialHistory, historyLimit } from './history';
import { sampleScene } from './engine/scene';

it('replays layers, identity and fields across repeated undo/redo without modifying commands', () => {
  const h = reduceHistory(initialHistory, {
    type: 'edit',
    patch: { scene: sampleScene, title: 'A' },
  });
  const reordered = { ...sampleScene, elements: sampleScene.elements.toReversed() };
  const latest = reduceHistory(h, { type: 'edit', patch: { scene: reordered, title: 'B' } });
  const saved = JSON.stringify(latest);
  let current = latest;
  for (let i = 0; i < 4; i++) {
    current = reduceHistory(current, { type: 'undo' });
    expect(current.present).toEqual(h.present);
    current = reduceHistory(current, { type: 'redo' });
    expect(current.present).toEqual(latest.present);
  }
  expect(JSON.stringify(latest)).toBe(saved);
  const undone = reduceHistory(latest, { type: 'undo' });
  expect(reduceHistory(undone, { type: 'edit', patch: { scene: h.present.scene } })).toBe(undone);
  expect(reduceHistory(undone, { type: 'edit', patch: { paper: 'sand' } }).future).toHaveLength(0);
});
it('drops the oldest commands while preserving the retained undo boundary', () => {
  let h = initialHistory;
  for (let i = 0; i < historyLimit + 3; i++)
    h = reduceHistory(h, { type: 'edit', patch: { title: String(i) } });
  expect(h.past).toHaveLength(historyLimit);
  while (h.past.length) h = reduceHistory(h, { type: 'undo' });
  expect(h.present.title).toBe('2');
  expect(h.future).toHaveLength(historyLimit);
});
