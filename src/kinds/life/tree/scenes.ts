import { onSite, type KindScene } from '../../../engine/run/things/scene';
import type { Part } from '../../../engine/simulate/life/tree/parts';
import { treeAt, type Tree } from '../../../engine/simulate/life/tree/record';

const oak = (n: number, at: readonly [number, number, number], stand: number, size = 1) => treeAt(n, onSite(0, at, 0).place, { species: 'oak', stand, g: 10 }, size, (0.37 * n + 0.2) % 1);
export const scenes: readonly KindScene<Tree, Part>[] = [
  { name: 'one oak', items: [oak(0, [0, 0, 0], 0)], eye: [8.25, -33, 1.7], to: [0, 0, 10.5], fovDeg: 48, sun: { heightDeg: 42, azimuthDeg: 215 }, like: ['living-ground-images/species/tree-oak'] },
  { name: 'by the trunk', items: [oak(0, [0, 0, 0], 0)], eye: [-1.8, -4, 1.6], to: [0, 0, 1.4], fovDeg: 50, sun: { heightDeg: 30, azimuthDeg: 230 } },
  { name: 'edge of a wood', items: Array.from({ length: 24 }, (_, i) => oak(i, [(i % 6 - 2.5) * 13 + 4 * Math.sin(5 * i), 60 + Math.floor(i / 6) * 14 + 4 * Math.cos(7 * i), 0], 1 + i % 3, 0.9 + 0.2 * ((i * 0.618) % 1))), eye: [0, 0, 1.7], to: [0, 70, 8], fovDeg: 50, sun: { heightDeg: 18, azimuthDeg: 250 } },
  { name: 'trees of a river bank', items: [['willow', -20, 0], ['alder', -6, 2], ['ash', 9, 4], ['elder', -1, -9], ['hawthorn', 6, -9]].map(([species, x, y], i) => treeAt(i, onSite(0, [x as number, y as number, 0], 0).place, { species: species as string, stand: 0, g: 10 }, 1, (0.37 * i + 0.2) % 1)), eye: [-4, -42, 1.7], to: [-4, 0, 9], fovDeg: 55, sun: { heightDeg: 24, azimuthDeg: 215 }, like: ['living-places-images/views/river'] },
];
