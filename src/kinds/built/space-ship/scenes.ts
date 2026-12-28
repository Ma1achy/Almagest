import { onSite, type KindScene } from '../../../engine/run/things/scene';
import type { Quat } from '../../../core/physics/matter/types';
import type { Piece } from '../../../makers/built/craft/pieces';
import type { Ship } from './work';
import { marsSpin, shipItem, shipOf } from './index';

const LYING: Quat = [0.5, 0.5, 0.5, 0.5], MID = [-23.2, -4.8, 0] as const;
const placed = (...request: Parameters<typeof shipItem>) => {
  const item = shipItem(...request);
  return item ? [item] : [];
};
const lying = (n: number, at: readonly [number, number, number], s: Ship) => placed(n, { ...onSite(0, at, 0).place, turn: LYING }, s);
export const scenes: readonly KindScene<Ship, Piece>[] = [
  { name: 'the ship', like: ['spacecraft-images/p/coast.png'], items: lying(0, MID, marsSpin()), eye: [27.6, 59.1, 18.7], to: [0, 0, 0], fovDeg: 37.3, sun: { heightDeg: 20, azimuthDeg: 60 } },
  { name: 'under push', items: lying(0, MID, marsSpin(true)), eye: [-38, 18, 9], to: [-12, -4, 0], fovDeg: 40, sun: { heightDeg: 15, azimuthDeg: 300 } },
  { name: 'far off', items: lying(0, MID, marsSpin()), eye: [2500, 1900, 400], to: [0, 0, 0], fovDeg: 3, sun: { heightDeg: 25, azimuthDeg: 40 } },
  { name: 'two seeds', items: [1, 2].flatMap(n => placed(n, onSite(0, [60 * (n - 1.5), 0, 0], 0).place, shipOf(n))), eye: [0, 130, 40], to: [0, 0, 24], fovDeg: 45, sun: { heightDeg: 30, azimuthDeg: 40 } },
];
