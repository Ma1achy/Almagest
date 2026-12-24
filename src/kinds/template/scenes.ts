import { onSite, type KindScene } from '../../engine/scene';
import { KINDS } from '../../engine/matter/kinds';
import { greyBall, type Ball } from './index';

export const scenes: readonly KindScene<Ball>[] = [
  { name: 'one ball', items: [onSite(0, [0, 0, 1], greyBall(1))], eye: [0, -8, 1.7], to: [0, 0, 1], fovDeg: 30, sun: { heightDeg: 35, azimuthDeg: 250 } },
  { name: 'near and far', items: [0.1, 1, 5].map((r, n) => onSite(n, [(n - 1) * 3, 4 ** n * 3, r], greyBall(r))), eye: [0, -8, 1.7], to: [0, 10, 1], fovDeg: 40, sun: { heightDeg: 15, azimuthDeg: 120 } },
  // From 400 km up: one ball before the world's edge, one half behind it, so that all three cases of the join are in one picture.
  { name: 'at the edge', items: [onSite(0, [-3e5, 7.2e5, 4.2e4], greyBall(6e4)), onSite(1, [6e5, 2.68e6, -9.4e5], greyBall(2.5e5))], eye: [0, 0, 4e5], to: [0, 1.5e6, -3.5e5], fovDeg: 50, sun: { heightDeg: 40, azimuthDeg: 230 } },
  // As many points of light as one picture may have (surface/points.ts), each under a pixel.
  { name: 'four thousand points', items: Array.from({ length: 4096 }, (_, n) => onSite(n, [(n % 64 - 31.5) * 40, 6000 + 40 * Math.floor(n / 64), 1], greyBall(1))), eye: [0, 0, 400], to: [0, 7000, 0], fovDeg: 30, sun: { heightDeg: 35, azimuthDeg: 250 } },
  // Every named material on a ball a metre wide, in the order of the list, from the top left on.
  { name: 'materials', items: Object.values(KINDS).map((make, n) => onSite(n, [(n % 9 - 4) * 1.15, 0, 0.55 + 1.15 * (4 - Math.floor(n / 9))], { radiusM: 0.5, material: make() })), eye: [0, -11, 2.85], to: [0, 0, 2.85], fovDeg: 34, sun: { heightDeg: 28, azimuthDeg: 235 }, like: ['engine-materials-images/side', 'engine-materials-images/more'] },
];
