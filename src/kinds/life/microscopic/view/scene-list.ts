import { type ThingId, KILN_AT } from '../../../../makers/built/made/small/ladder';

export interface SmallScene { id: string; name: string; thing: ThingId; field: number; fov: number; like: string }
export const SMALL_SCENES: readonly SmallScene[] = [
  { id: 'leaf-to-atom', name: 'Leaf to atom', thing: 'leaf', field: 0.115, fov: 30, like: 'ladder-leaf.png' },
  { id: 'pond-drop', name: 'Drop of pond water', thing: 'pond', field: 1.5e-3, fov: 30, like: 'pond.png' },
  { id: 'sea-to-proton', name: 'Sea to proton', thing: 'sea', field: 0.11, fov: 30, like: 'ladder-sea.png' },

  { id: 'kiln-to-atom', name: 'Back of a Kiln', thing: 'kiln', field: KILN_AT.far.field * 1e-3, fov: 2 * Math.atan(0.375 / 2.6) * 180 / Math.PI, like: 'ladder-alien.png' },
  { id: 'kiln-glass', name: 'Glass of a Kiln', thing: 'smoke', field: KILN_AT.near * 1e-3, fov: 2 * Math.atan(0.375 / 2.6) * 180 / Math.PI, like: 'ladder-alien.png' },

  { id: 'sand-to-atom', name: 'Sand to atom', thing: 'sand', field: 0.11, fov: 2 * Math.atan(0.375 / 2.2) * 180 / Math.PI, like: 'quartz.png' },

  { id: 'inside-a-cell', name: 'Inside a bacterium', thing: 'pond', field: 130e-9, fov: 2 * Math.atan(65 * 11 / 16 / 264.8) * 180 / Math.PI, like: 'crowd.png' },
];
export const GALAXY_TO_ATOM = 'galaxy-to-atom';

export const sceneOf = (id: unknown): SmallScene | undefined => SMALL_SCENES.find(s => s.id === id);
