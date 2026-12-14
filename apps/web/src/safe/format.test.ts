import { expect, it } from 'vitest';
import { initialBoard } from '../history';
import { sampleScene, type Shape } from '../engine/scene';
import { backupJson, documentJson, parseFile } from './format';

const a = { x: -12, y: 7 },
  b = { x: 42, y: -4 };
const base = { id: 'A', start: a, end: b };
const fixtures: Shape[][] = [
  [],
  [...sampleScene.elements],
  ...(['rectangle', 'ellipse', 'diamond', 'line', 'arrow'] as const).map((kind) => [
    { ...base, kind },
  ]),
  [{ ...base, kind: 'text', text: 'Launch 🚀 <&>' }],
  [{ ...base, kind: 'pencil', points: [a] }],
  [{ ...base, kind: 'pencil', points: [a, b, a] }],
  [{ ...base, kind: 'eraser', points: [a, b] }],
  [{ ...base, kind: 'diamond', matrix: [0, 1, -1, 0, 100, -100] }],
  [{ ...base, kind: 'rectangle', matrix: [-2, 0, 0, 3, 7, 4] }],
  [
    { ...base, kind: 'ellipse', group: 'G' },
    { ...base, id: 'B', kind: 'text', group: 'G', text: 'Grouped' },
  ],
  [
    { ...base, kind: 'rectangle' },
    { ...base, id: 'B', kind: 'arrow', anchors: { start: { id: 'A', local: a } } },
  ],
  [
    {
      ...base,
      kind: 'line',
      style: { stroke: '#abcdef', fill: '#010203', width: 9, opacity: 0.35 },
    },
  ],
  [
    {
      ...base,
      kind: 'rectangle',
      style: { stroke: '#000000', fill: '#ffffff', width: 1, opacity: 0 },
    },
  ],
  [{ ...base, kind: 'text', text: '日本語' }],
  [...sampleScene.elements.toReversed()],
  Array.from({ length: 500 }, (_, i) => ({ ...base, id: String(i), kind: 'rectangle' as const })),
];
it.each(fixtures.map((elements, index) => ({ elements, index })))(
  'portable backup round trip $index',
  ({ elements, index }) => {
    const board = {
      ...initialBoard,
      title: 'Board ' + index,
      example: index % 2 === 0,
      grid: index % 3 === 0,
      paper: ['sand', 'sage', 'neutral'][index % 3]!,
      scene: { version: 1 as const, elements },
    };
    const entries = [
      { board: initialBoard, name: 'Start', time: 100 },
      { board, name: '', time: 120 },
    ];
    const restored = parseFile(backupJson(entries));
    expect(restored).toEqual(entries);
    expect(parseFile(documentJson(board))[0]?.board).toEqual(board);
  },
);
