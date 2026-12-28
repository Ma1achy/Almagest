import type { KindScene } from '../../../engine/run/things/scene';
import { SITE } from '../../../engine/run/things/scene';
import { gentle } from '../../../makers/life/flora/sites/site';
import { wood } from '../../../makers/life/flora/sites/wood';
import { patchesAt, type FarTree, type Wood } from './index';

const strip = (from: number, deep: number, wide: number) => wood(gentle(11, { T: 9.5, wet: 0.56, relief: 2.2, cover: 0.86 }), -wide, from, wide, from + deep, { trees: ['oak', 'birch', 'maple'], bushes: ['hazel'] }).map(stem => ({ stem, at: [stem.x, stem.y, 0] as const }));
const items = [0, 1, 2].flatMap(k => patchesAt(100 * k, { frame: SITE, offset: [0, 0, 0], turn: [0, 0, 0, 1] }, strip(300 + 130 * k, 130, 200)));
export const scenes: readonly KindScene<Wood, FarTree>[] = [
  { name: 'a wood from 300 m', items, eye: [0, 0, 20], to: [0, 400, 8], fovDeg: 45, sun: { heightDeg: 31, azimuthDeg: 300 }, like: ['living-ground-images/views/wood-autumn'] },
];
