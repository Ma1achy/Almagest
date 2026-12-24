import { onSite, type KindScene } from '../../engine/scene';
import { greyBall, type Ball } from './index';

export const scenes: readonly KindScene<Ball>[] = [
  { name: 'one ball', items: [onSite(0, [0, 0, 1], greyBall(1))], eye: [0, -8, 1.7], to: [0, 0, 1], fovDeg: 30, sun: { heightDeg: 35, azimuthDeg: 250 } },
  { name: 'near and far', items: [0.1, 1, 5].map((r, n) => onSite(n, [(n - 1) * 3, 4 ** n * 3, r], greyBall(r))), eye: [0, -8, 1.7], to: [0, 10, 1], fovDeg: 40, sun: { heightDeg: 15, azimuthDeg: 120 } },
];
