import { SITE, type KindScene } from '../../engine/scene';
import { type Bunch, item, lots, type Lot } from './index';

const put = (f: (l: Lot) => boolean) => lots().filter(f).map((l, n) => item(n, l, { frame: SITE, offset: [...l.foot], turn: [0, 0, Math.sin(l.turn / 2), Math.cos(l.turn / 2)] })), near = (l: Lot, r: number) => Math.hypot(l.foot[0], l.foot[1] - 4) < r;
export const scenes: readonly KindScene<Lot, Bunch>[] = [
  // Of the old picture only what is near; the whole wood is the place `beech wood` (tools/kinds/site.ts, `maker`).
  { name: 'log and ferns', get items() { return put(l => near(l, 6) && l.what !== 'litter'); }, eye: [0, 0, 1.675], to: [0, 10, 0.45], fovDeg: 35.6, sun: { heightDeg: 43, azimuthDeg: 292 }, like: ['photo-real-images/final/wood-3024'] },
];
