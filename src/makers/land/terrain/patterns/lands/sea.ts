import type { Entry } from '../scenes.ts';
import type { Land, OpenSea } from '../render.ts';
import type { SwellTrain } from '../../../waters/light/spectrum.ts';
import { ROCK, rock } from '../matter.ts';

const DEPTH_M = 200, DEG = Math.PI / 180;
// source: cloud/ocean-2 views.rs, the wind (m/s, blowing toward so many degrees left of x), the way it had over the water, the pigment, and the star's height and side, and one far swell (height, length, way); the clouds of those views are not in it
const far = (significantHeightM: number, wavelengthM: number, toward: number): SwellTrain =>
  ({ significantHeightM, wavelengthM, directionRad: toward * DEG, directionalSpreadRad: 0.14, spectralWidth: 0.11 });
const sea = (windMS: number, toward: number, fetchM: number, swell: SwellTrain, sun: Land['sun'], cam: Land['cam']): Entry => ({ make: () => {
  const open: OpenSea = { windMS: [windMS * Math.cos(toward * DEG), windMS * Math.sin(toward * DEG)], fetchM, chlorophyllMgM3: 0.28, swells: [swell] };
  return { sky: { kind: 'air' }, sun, cam, base: () => -DEPTH_M, matter: (Q, S) => rock(ROCK.basalt!, Q, S, 1),
    water: { milk: 0, fine: 1, tea: 0, rough: 0, flat: 0, level: () => 0, open } };
} });

export const SEA: Record<string, Entry> = {
  'sea-calm': sea(1.6, 60, 2e4, far(0.45, 95, 200), [48, 65], { x: 0, y: 0, up: 2.4, over: 'water', yaw: 20, pitch: -5, fov: 50 }),
  'sea-breeze': sea(7.5, 200, 3e5, far(0.8, 120, 150), [48, 80], { x: 0, y: 0, up: 3.2, over: 'water', yaw: 20, pitch: -5, fov: 50 }),
  'sea-gale': sea(20, 175, 5e5, far(2, 190, 140), [48, 60], { x: 0, y: 0, up: 4, over: 'water', yaw: 5, pitch: -3, fov: 52 }),
  'sea-hurricane': sea(44, 185, 3e5, far(5, 280, 130), [38, 80], { x: 0, y: 0, up: 6, over: 'water', yaw: 10, pitch: -2, fov: 55 }),
};
