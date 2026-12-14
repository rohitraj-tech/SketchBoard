import type { Scene, Shape } from '../engine/scene';
type Fixture = { name: string; scene: Scene; semantic: boolean; expected: string[] };
const node = (id: string, x: number, y = 0, extra: Partial<Shape> = {}): Shape =>
  ({ id, kind: 'rectangle', start: { x, y }, end: { x: x + 40, y: y + 40 }, ...extra }) as Shape;
const label = (id: string, x: number, y = 0): Shape => ({
  id: 'text-' + id,
  kind: 'text',
  start: { x: x + 4, y: y + 4 },
  end: { x: x + 4, y: y + 4 },
  text: id,
});
const link = (id: string, a: string, b: string, startX: number, endX: number): Shape => ({
  id,
  kind: 'arrow',
  start: { x: startX, y: 20 },
  end: { x: endX, y: 20 },
  anchors: {
    start: { id: a, local: { x: startX, y: 20 } },
    end: { id: b, local: { x: endX, y: 20 } },
  },
});
const scene = (...elements: Shape[]): Scene => ({ version: 1, elements });
const a = node('A', 0),
  b = node('B', 240),
  c = node('C', 120, -10);
const connector = link('L', 'A', 'B', 40, 240);
const broken: Shape = {
  id: 'L',
  kind: 'arrow',
  start: { x: 40, y: 20 },
  end: { x: 200, y: 20 },
  anchors: { start: { id: 'missing', local: { x: 0, y: 0 } } },
};
/** Hand-labeled, synthetic cases exercise both positives and intentional arrangements. */
export const fixtures: Fixture[] = [
  { name: 'empty canvas', scene: scene(), semantic: false, expected: [] },
  {
    name: 'free arrow is intentional',
    scene: scene({ id: 'F', kind: 'arrow', start: { x: 0, y: 0 }, end: { x: 100, y: 100 } }),
    semantic: true,
    expected: [],
  },
  { name: 'separate nodes in drawing mode', scene: scene(a, b), semantic: false, expected: [] },
  {
    name: 'substantial independent overlap',
    scene: scene(a, node('B', 20)),
    semantic: false,
    expected: ['overlap:A:B'],
  },
  {
    name: 'intentional grouped overlap',
    scene: scene(node('A', 0, 0, { group: 'group' }), node('B', 20, 0, { group: 'group' })),
    semantic: true,
    expected: ['disconnected:A', 'disconnected:B', 'label:A', 'label:B'],
  },
  {
    name: 'contained child is intentional',
    scene: scene(a, { id: 'B', kind: 'ellipse', start: { x: 10, y: 10 }, end: { x: 30, y: 30 } }),
    semantic: false,
    expected: [],
  },
  { name: 'edge touching', scene: scene(a, node('B', 40)), semantic: false, expected: [] },
  { name: 'minor overlap', scene: scene(a, node('B', 35)), semantic: false, expected: [] },
  {
    name: 'transparent object',
    scene: scene(
      a,
      node('B', 20, 0, { style: { stroke: '#000000', fill: '#ffffff', width: 2, opacity: 0 } }),
    ),
    semantic: false,
    expected: [],
  },
  {
    name: 'missing explicit target',
    scene: scene(broken),
    semantic: false,
    expected: ['broken:L:start'],
  },
  {
    name: 'bound connector hits unrelated node',
    scene: scene(a, b, c, connector),
    semantic: false,
    expected: ['crossing:L'],
  },
  {
    name: 'free connector over node',
    scene: scene(c, { id: 'free', kind: 'arrow', start: { x: 40, y: 20 }, end: { x: 240, y: 20 } }),
    semantic: false,
    expected: [],
  },
  {
    name: 'connected and labeled',
    scene: scene(a, b, connector, label('A', 0), label('B', 240)),
    semantic: true,
    expected: [],
  },
  {
    name: 'disconnected labeled node',
    scene: scene(a, b, node('C', 400), connector, label('A', 0), label('B', 240), label('C', 400)),
    semantic: true,
    expected: ['disconnected:C'],
  },
  {
    name: 'missing label',
    scene: scene(a, b, connector, label('A', 0)),
    semantic: true,
    expected: ['label:B'],
  },
  {
    name: 'valid binding and no overlap',
    scene: scene(a, b, connector),
    semantic: false,
    expected: [],
  },
];
