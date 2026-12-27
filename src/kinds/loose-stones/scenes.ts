import { onSite, type KindScene } from '../../engine/scene';
import { materialRow, type V3 } from '../../core/matter/types';
import { randF32 } from '../../core/random/rng';
import { patch, type Patch, type Stone } from './index';

const material = materialRow({ rough: 0.5 });
/** Stones strewn on a level square, `side` blocks to a side. */
function strewn(n: number, middle: V3, widthM: number, sideM: number, count: number) {
  const B = 4, blocks: Stone[][] = Array.from({ length: B * B }, () => []), u = (i: number, q: number) => randF32(91 + n, 7002, i, q);
  for (let i = 0; i < count; i++) {
    const x = u(i, 0), y = u(i, 1), a = 6.283 * u(i, 2), sizeM = widthM * (0.5 + 0.5 * u(i, 3));
    blocks[Math.floor(y * B) * B + Math.floor(x * B)]!.push({ at: [(x - 0.5) * sideM, (y - 0.5) * sideM, 0.1 * sizeM], turn: [0, 0, Math.sin(a / 2), Math.cos(a / 2)], sizeM, shape: i % 8, own: u(i, 4) });
  }
  const p = patch(n, onSite(n, middle, 0).place, widthM, material, blocks)!;
  return p;
}
export const scenes: readonly KindScene<Patch, Stone>[] = [
  { name: 'at your feet', items: [strewn(0, [0, 3, 0], 0.4, 8, 60), strewn(1, [0, 8, 0], 1.2, 24, 24)], eye: [0, -3, 1.6], to: [0, 3, 0.2], fovDeg: 50, sun: { heightDeg: 25, azimuthDeg: 280 }, like: ['ground-close-images/views/mars', 'ground-close-images/views/moon'] },
  // All eight bodies, where the levels change.
  { name: 'eight', items: [patch(0, onSite(0, [0, 0, 0], 0).place, 1, material, [Array.from({ length: 8 }, (_, i): Stone => ({ at: [(i % 4 - 1.5) * 1.4, Math.floor(i / 4) * 1.6, 0.25], turn: [0, 0, 0, 1], sizeM: 1, shape: i, own: 0.5 }))])!], eye: [0, -6, 2.2], to: [0, 0.6, 0.3], fovDeg: 45, sun: { heightDeg: 30, azimuthDeg: 240 } },
];
