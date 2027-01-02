import type { Entry } from '../scenes.ts';
import type { Land, OpenSea } from '../render.ts';
import { ROCK, rock } from '../matter.ts';

const DEPTH_M = 200, DEG = Math.PI / 180;
// source: cloud/ocean-2 views.rs, the wind (m/s, blowing toward so many degrees left of x), the way it had over the water, the pigment, and the star's height and side; the swells and the clouds of those views are not in it
const sea = (windMS: number, toward: number, fetchM: number, sun: Land['sun'], cam: Land['cam']): Entry => ({ make: () => {
  const open: OpenSea = { windMS: [windMS * Math.cos(toward * DEG), windMS * Math.sin(toward * DEG)], fetchM, chlorophyllMgM3: 0.28 };
  return { sky: { kind: 'air' }, sun, cam, base: () => -DEPTH_M, matter: (Q, S) => rock(ROCK.basalt!, Q, S, 1),
    water: { milk: 0, fine: 1, tea: 0, rough: 0, flat: 0, level: () => 0, open } };
} });

export const SEA: Record<string, Entry> = {
  'sea-calm': sea(1.6, 60, 2e4, [48, 65], { x: 0, y: 0, up: 2.4, over: 'water', yaw: 20, pitch: -5, fov: 50 }),
  'sea-breeze': sea(7.5, 200, 3e5, [48, 80], { x: 0, y: 0, up: 3.2, over: 'water', yaw: 20, pitch: -5, fov: 50 }),
  'sea-gale': sea(20, 175, 5e5, [48, 60], { x: 0, y: 0, up: 4, over: 'water', yaw: 5, pitch: -3, fov: 52 }),
  'sea-hurricane': sea(44, 185, 3e5, [38, 80], { x: 0, y: 0, up: 6, over: 'water', yaw: 10, pitch: -2, fov: 55 }),
};
