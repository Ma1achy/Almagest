import { onSite, type KindScene } from '../../engine/scene';
import type { Piece } from '../../makers/craft/pieces';
import type { Station } from './form';
import { stationItem, stationNow, stationOf } from './index';

// The first is the makers' own picture: their eye, lens and sun (space-builders, `station`).
const station = stationItem(0, onSite(0, [0, 0, 0], 0).place, stationNow(0.32));
export const scenes: readonly KindScene<Station, Piece>[] = [
  { name: 'the station', like: ['space-builders-images/station.png'], items: [station], eye: [-34, 46, 10], to: [0, 1, -1.5], fovDeg: 32.3, sun: { heightDeg: 8, azimuthDeg: 65 } },
  { name: 'at the dock', like: ['spacecraft-images/p/dock.png'], items: [station], eye: [21, 10.5, -2.8], to: [13, 9.4, -3.8], fovDeg: 40, sun: { heightDeg: 20, azimuthDeg: 70 } },
  { name: 'far off', items: [station], eye: [-3000, 2200, 500], to: [0, 0, 0], fovDeg: 4, sun: { heightDeg: 25, azimuthDeg: 40 } },
  { name: 'wings to the sun', items: [stationItem(0, onSite(0, [0, 0, 0], 0).place, stationNow())], eye: [-34, 46, 10], to: [0, 1, -1.5], fovDeg: 40, sun: { heightDeg: 35, azimuthDeg: 20 } },
  { name: 'two seeds', items: [1, 2].map(n => stationItem(n, onSite(0, [90 * (n - 1.5), 0, 0], 0).place, stationOf(n))), eye: [0, 200, 60], to: [0, 0, 0], fovDeg: 45, sun: { heightDeg: 30, azimuthDeg: 40 } },
];
