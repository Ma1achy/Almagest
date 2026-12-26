import type { Item } from '../../engine/kind';
import { onSite, type KindScene } from '../../engine/scene';
import { someDeer, type Deer, type Part } from './index';

const at = (x: number, y: number) => onSite(0, [x, y, 0], 0).place;
/** Asked when a scene is opened, once: on a page the maker may not be there yet when the list is read. */
const made = new Map<string, readonly Item<Deer, Part>[]>(), once = (name: string, make: () => readonly Item<Deer, Part>[]) => made.get(name) ?? made.set(name, make()).get(name)!;
export const scenes: readonly KindScene<Deer, Part>[] = [
  // She stands for ten seconds, walks half a circle and feeds: the walk is seconds 10 to 18 of the clock.
  { name: 'a hind', like: ['earth-animals-images/views/grazer-5m.png'], get items() { return once('a hind', () => [someDeer(1, at(0, 0), 'hind', 0)]); }, eye: [-1.2, -3.6, 1.5], to: [0.1, 1.25, 0.8], fovDeg: 30, sun: { heightDeg: 40, azimuthDeg: 235 } },
  { name: 'her walk', like: ['earth-animals-images/clips/walk.mp4'], get items() { return once('her walk', () => [someDeer(1, at(0, 0), 'hind', 0)]); }, eye: [2.2, -7, 1.3], to: [2.2, 1.2, 0.7], fovDeg: 34, sun: { heightDeg: 40, azimuthDeg: 235 } },
  { name: 'her head', like: ['earth-animals-images/views/grazer-head.png'], get items() { return once('her head', () => [someDeer(1, at(0, 0), 'hind', 0)]); }, eye: [3.6, -1.6, 1.35], to: [0.75, 1.25, 1.15], fovDeg: 13, sun: { heightDeg: 40, azimuthDeg: 200 } },
  { name: 'a stag', get items() { return once('a stag', () => [someDeer(2, at(0, 0), 'stag', 0)]); }, eye: [1.6, -6, 1.5], to: [-1.4, 0, 1.05], fovDeg: 34, sun: { heightDeg: 24, azimuthDeg: 130 } },
  { name: 'a herd', get items() { return once('a herd', () => [['hind', -9, 0], ['hind', 0, 4], ['stag', 9, -2], ['calf', -3, -8], ['old-hind', 6, 11]].map(([id, x, y], i) => someDeer(i, at(x as number, y as number), id as 'hind'))); }, eye: [-4, -34, 3], to: [0, 0, 0.8], fovDeg: 40, sun: { heightDeg: 14, azimuthDeg: 250 } },
  { name: 'far off', get items() { return once('far off', () => [someDeer(1, at(0, 0), 'hind')]); }, eye: [-60, -240, 8], to: [0, 0, 1], fovDeg: 6, sun: { heightDeg: 28, azimuthDeg: 235 } },
];
