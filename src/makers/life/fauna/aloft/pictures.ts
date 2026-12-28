// source: cloud/cloud-life views.py SCENES (km, deg)
import type { Herd, Wind } from './herd.ts';
type Degrees = number;
type Kilometres = number;
export const SKY_SUN: Readonly<Record<string, readonly [elDeg: Degrees, azDeg: Degrees]>> = {
  tarn: [9, 70], ambergate: [9, 80], rubicel: [8, 60], fairlead: [32, 78], ember: [-30, 60],
};
export interface Guests { kind: string; skin: string; n: number; lo: number; hi: number; size: number; seed: number }
export type HerdBy = Omit<Herd, 'at' | 'wind' | 'spread' | 'seed'> & {
  by: [distKm: Kilometres, azRightDeg: Degrees, upKm: Kilometres];
  spread?: [Kilometres, Kilometres, Kilometres];
  wind?: Wind;
  seed?: number;
};
export interface OneBy {
  kind: string;
  by: [distKm: Kilometres, azRightDeg: Degrees, upKm: Kilometres];
  turn: Degrees;
  pitch?: Degrees;
  roll?: Degrees;
  seed: number;
  size?: number;
  t?: number;
  wind?: [Degrees, Degrees];
  fold?: number;
  gust?: number;
  glow?: number;
  guests?: Guests[];
}
export interface Picture {
  sky: string;
  cam: [xKm: Kilometres, yKm: Kilometres, zKm: Kilometres, azDeg: Degrees, elDeg: Degrees, fovDeg: Degrees];
  herds: HerdBy[];
  more?: OneBy[];
  close?: [distKm: Kilometres, walkAzDeg: Degrees, walkElDeg: Degrees, lookAzDeg: Degrees, lookElDeg: Degrees];
}
export const wind = (speed = 20, to = 60, z0 = 0, shear = 1.5, wave: [number, number, number] = [12, 0, 8]): Wind => ({ speed, to, z0, shear, wave });
const reef = (n: number, seed = 4, hi = .30, size = .5): Guests[] => [{ kind: 'reeffan', skin: 'hide', n, lo: .0, hi, size, seed }];
export const PICTURES: Readonly<Record<string, Picture>> = {
  'tarn_gorge': { sky: 'tarn', cam: [-9, -20, -6, -2, -5, 56], herds: [{ kind: 'hollowhill', n: 20, by: [40, 3, -9], way: 'drift', spread: [22, 44, 11], seed: 14, size: 1.5, clump: 1. }, { kind: 'strainling', n: 18, by: [2.2, -14, -.35], way: 'swim', seed: 3, speed: .02, gap: .17, turn: 1.2, yaw: 40 }], more: [{ kind: 'hollowhill', by: [5.0, 11, .75], turn: 20, seed: 0, size: 1.05, t: 9., wind: [70., 3.], guests: [...reef(500)] }] },
  'tarn_dusk': { sky: 'tarn', cam: [0, -20, -9, 48, -1, 58], herds: [{ kind: 'hollowhill', n: 15, by: [27, 0, .3], way: 'drift', spread: [30, 34, 8], seed: 8, size: 1.5, clump: .6 }, { kind: 'strainling', n: 22, by: [3.2, -10, .1], way: 'swim', seed: 5, speed: .02, gap: .2, turn: 1.4, yaw: 100 }] },
  'tarn_stoop': { sky: 'tarn', cam: [0, -20, -10, 46, 3, 54], herds: [{ kind: 'hollowhill', n: 8, by: [24, 8, 1], way: 'drift', spread: [26, 22, 7], seed: 8, size: 1.4 }, { kind: 'strainling', n: 7, by: [.62, -16, -.075], way: 'swim', seed: 5, speed: .02, gap: .13, turn: .8, yaw: 70 }], more: [{ kind: 'nightjib', by: [.40, -3, .035], turn: 122, pitch: -20, roll: -46, seed: 0, t: 4., fold: .05, size: 1.0 }, { kind: 'nightjib', by: [1.25, 14, .36], turn: 100, pitch: -52, roll: 8, seed: 3, t: 22., fold: .85, size: 1.0 }] },
  'tarn_crown': { sky: 'tarn', cam: [0, -20, -7.6, 50, -11, 66], herds: [{ kind: 'hollowhill', n: 9, by: [17, 2, -1], way: 'drift', spread: [16, 22, 5], seed: 9, size: 1.3 }, { kind: 'strainling', n: 12, by: [1.2, 12, .10], way: 'swim', seed: 4, speed: .02, gap: .10, turn: 1., yaw: 130 }], more: [{ kind: 'hollowhill', by: [1.18, -9, -.20], turn: 30, seed: 0, size: 1.2, t: 9., wind: [70., 3.], guests: [...reef(2600, 4, .36, .62)] }] },
  'tarn_night': { sky: 'tarn', cam: [0, -20, -8, -6, 0, 58], herds: [{ kind: 'hollowhill', n: 13, by: [27, 2, -1], way: 'drift', spread: [18, 32, 8], seed: 14, size: 1.45, glow: .012, clump: .7 }, { kind: 'strainling', n: 14, by: [1.5, -13, .1], way: 'swim', seed: 3, speed: .02, gap: .12, turn: 1.2, yaw: 60, glow: .012 }], more: [{ kind: 'hollowhill', by: [5.2, -15, 1.05], turn: 0, seed: 2, size: 1.1, t: 30., wind: [70., 3.], glow: .02 }] },
  'tarn_skin': { sky: 'tarn', cam: [0, -20, -8, 162, 0, 60], herds: [{ kind: 'hollowhill', n: 7, by: [19, 2, -1], way: 'drift', spread: [16, 22, 5], seed: 9, size: 1.3 }], more: [{ kind: 'hollowhill', by: [2.2, 0, .24], turn: 30, seed: 0, size: 1.2, t: 9., wind: [70., 3.], guests: [...reef(2600, 4, .36, .62), ...reef(500, 9, .7, .06)] }], close: [.006, 153, 1, 118, 4] },
  'amber_gorge': { sky: 'ambergate', cam: [-3.1, -10, 5.6, 8, -6, 58], herds: [{ kind: 'mistcomb', n: 110, by: [2.4, 2, -.45], way: 'drift', spread: [5., 1.7, .8], seed: 2, size: 1.5, clump: 1., thread: .5 }, { kind: 'tippler', n: 5, by: [.10, 12, -.012], way: 'drift', spread: [.05, .05, .03], seed: 5, clump: .6 }], more: [{ kind: 'mistcomb', by: [.15, -11, .046], turn: 0, seed: 0, t: 5., wind: [60., 4.], size: 1.25 }] },
  'amber_harp': { sky: 'ambergate', cam: [-3.1, -10, 6.2, 48, 3, 50], herds: [{ kind: 'mistcomb', n: 40, by: [1.5, 0, .1], way: 'drift', spread: [2.4, 1.3, .6], seed: 2, clump: 1. }], more: [{ kind: 'mistcomb', by: [.118, 7, .052], turn: 0, seed: 3, t: 5., wind: [60., 3.], size: 1.1 }, { kind: 'tippler', by: [.030, -9, -.0005], turn: 62, pitch: 8, roll: -14, seed: 0, t: .2, size: 1.25 }, { kind: 'tippler', by: [.058, -3, .009], turn: 75, pitch: 14, roll: 10, seed: 2, t: .9 }, { kind: 'tippler', by: [.085, 1, -.012], turn: 40, pitch: 4, seed: 4, t: 1.4 }] },
  'ruby_dark': { sky: 'rubicel', cam: [0, -60, 75, 40, -3, 60], herds: [{ kind: 'sablecap', n: 24, by: [36, -6, -4], way: 'drift', spread: [34, 44, 12], seed: 6, size: 1.7, clump: .8 }, { kind: 'loomer', n: 4, by: [3.6, 14, -.35], way: 'swim', seed: 3, speed: .02, gap: .9, turn: 4, yaw: -20 }] },
  'ruby_deck': { sky: 'rubicel', cam: [0, -60, 108, 26, -9, 60], herds: [{ kind: 'sablecap', n: 46, by: [52, 0, -17], way: 'drift', spread: [60, 72, 8], seed: 7, size: 1.8, clump: 1. }], more: [{ kind: 'sablecap', by: [7.0, -13, .5], turn: 0, seed: 2, size: 1.15, t: 40., wind: [60., 3.] }] },
  'ruby_loomer': { sky: 'rubicel', cam: [0, -60, 74, 70, 1, 56], herds: [{ kind: 'sablecap', n: 14, by: [24, 6, -2], way: 'drift', spread: [26, 30, 9], seed: 6, size: 1.6, clump: .6 }], more: [{ kind: 'loomer', by: [.95, -7, .02], turn: 118, pitch: 4, roll: -17, seed: 0, t: 6., size: 1.1, wind: [60., 2.] }, { kind: 'loomer', by: [2.6, 9, .28], turn: 126, pitch: 2, roll: -8, seed: 2, t: 19., wind: [60., 2.] }] },
  'fair_tower': { sky: 'fairlead', cam: [0, -20, 9, -34, -3, 54], herds: [{ kind: 'stayer', n: 34, by: [.21, 4, .020], way: 'soar', spread: [1, 1, .09], seed: 8, speed: .009, turn: .06, g: 4.4 }, { kind: 'glassberry', n: 260, by: [.14, 0, -.030], way: 'drift', spread: [.20, .16, .05], seed: 9, thread: 1., wind: wind(20, 50) }], more: [{ kind: 'stayer', by: [.0135, -5, -.0010], turn: 140, pitch: 5, roll: 20, seed: 0, t: .35, size: 1., gust: .6 }, { kind: 'glassberry', by: [.0095, 19, -.0005], turn: 0, seed: 2, t: 2., wind: [60., 5.] }, { kind: 'glassberry', by: [.0135, 24, .002], turn: 0, seed: 4, t: 7., wind: [60., 5.], size: .8 }] },
  'fair_thread': { sky: 'fairlead', cam: [0, -20, 13, -34, -10, 60], herds: [{ kind: 'glassberry', n: 6000, by: [.62, 0, -.10], way: 'drift', spread: [1.6, .5, .20], seed: 4, thread: 1., wind: wind(20, 30) }, { kind: 'stayer', n: 150, by: [.5, 0, -.05], way: 'soar', spread: [1, 1, .2], seed: 8, speed: .009, turn: .16, g: 4.4 }] },
  'ember_nets': { sky: 'ember', cam: [0, -24, 9.5, -8, -5, 58], herds: [{ kind: 'glimnet', n: 14, by: [19, 3, -.8], way: 'drift', spread: [18, 20, 6], seed: 6, size: 1.45, glow: .014, clump: .8 }], more: [{ kind: 'glimnet', by: [4.6, -11, 1.35], turn: 0, seed: 0, t: 20., wind: [70., 4.], size: 1.0, glow: .014 }] },
};
