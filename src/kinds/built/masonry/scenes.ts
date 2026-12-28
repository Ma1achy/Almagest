import { onSite, type KindScene } from '../../../engine/run/things/scene';
import { cottage, type House } from './index';

const house = onSite(0, [0, 0, 0], cottage(5));
export const scenes: readonly KindScene<House>[] = [
  { name: 'the house', items: [house], eye: [-11, -16.2, 1.55], to: [1.1, -0.2, 2.5], fovDeg: 50, sun: { heightDeg: 24, azimuthDeg: 242 }, like: ['buildings-images/views/cottage'] },
  { name: 'the wall', items: [house], eye: [-2.6, -5, 1.6], to: [-1.6, -2.7, 1.5], fovDeg: 45, sun: { heightDeg: 40, azimuthDeg: 215 } },
  { name: 'far off', items: [house], eye: [-90, -140, 12], to: [0, 0, 3], fovDeg: 12, sun: { heightDeg: 25, azimuthDeg: 250 } },
];
