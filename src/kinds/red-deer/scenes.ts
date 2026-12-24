import { onSite, type KindScene } from '../../engine/scene';
import { someDeer, type Deer, type Part } from './index';

const at = (x: number, y: number) => onSite(0, [x, y, 0], 0).place;
export const scenes: readonly KindScene<Deer, Part>[] = [
  { name: 'a hind', items: [someDeer(1, at(0, 0), 'hind', 0)], eye: [-3, -5.5, 1.5], to: [-1.6, 0, 0.75], fovDeg: 26, sun: { heightDeg: 28, azimuthDeg: 235 } },
  { name: 'a stag', items: [someDeer(2, at(0, 0), 'stag', 0)], eye: [1.6, -6, 1.5], to: [-1.4, 0, 1.05], fovDeg: 34, sun: { heightDeg: 24, azimuthDeg: 130 } },
  { name: 'a herd', items: [['hind', -9, 0], ['hind', 0, 4], ['stag', 9, -2], ['calf', -3, -8], ['old-hind', 6, 11]].map(([id, x, y], i) => someDeer(i, at(x as number, y as number), id as 'hind')), eye: [-4, -34, 3], to: [0, 0, 0.8], fovDeg: 40, sun: { heightDeg: 14, azimuthDeg: 250 } },
  { name: 'far off', items: [someDeer(1, at(0, 0), 'hind')], eye: [-60, -240, 8], to: [0, 0, 1], fovDeg: 6, sun: { heightDeg: 28, azimuthDeg: 235 } },
];
