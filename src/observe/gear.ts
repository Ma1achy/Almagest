import { clamp, curve, spectrum, times, type Spectrum } from './light';
import { pow } from '../core/math/det';

export interface Optics {
  apertureM: number; focalM: number;
  obstruction?: number;
  transmission: number | Spectrum;
  vanes?: { count: number; widthM: number; turnDeg?: number };
  blades?: { count: number; turnDeg?: number };
  blurUm: number;
  defocusUm?: number;
  cornerStops?: number;
  wide?: boolean;
}
export interface Gain { label: string;   readE: number;   fullE: number;   ePerStep: number }
type QuantumEfficiency = readonly [Spectrum] | readonly [red: Spectrum, green: Spectrum, blue: Spectrum];
export interface Sensor {
  name: string;
  width: number;
  height: number;
  pixelUm: number;
  qe: QuantumEfficiency;
  gains: readonly [Gain, ...Gain[]];
  bits: number; offset: number;
  darkE: number; darkAtC: number; darkDoublesC: number;
  cooledC?: number;
  uneven?: number;
}
export interface Mount { kind: 'fixed' | 'tracked' | 'space';   errorArcsec?: number; driftArcsecPerMin?: number }
export interface Gear { name: string; optics: Optics; sensor: Sensor; mount: Mount; filter?: { name: string; through: Spectrum }; longestS: number }

const B = curve([[380, .1], [400, .35], [420, .62], [440, .82], [460, .85], [480, .72], [500, .42], [520, .18], [540, .08], [560, .04], [650, .03], [700, .05], [760, .15], [820, .3], [900, .22], [1000, .08], [1100, 0]]);
const G = curve([[380, .03], [420, .06], [440, .08], [460, .15], [480, .4], [500, .7], [520, .95], [530, 1], [540, .98], [560, .86], [580, .6], [600, .3], [620, .15], [650, .08], [700, .12], [760, .2], [820, .3], [900, .22], [1000, .08], [1100, 0]]);
const R = curve([[380, .03], [420, .06], [440, .04], [540, .06], [560, .12], [580, .55], [600, .85], [610, .87], [620, .85], [640, .76], [660, .66], [680, .58], [700, .52], [760, .42], [820, .32], [900, .22], [1000, .08], [1100, 0]]);
export const STOCK_WINDOW = spectrum(curve([[380, 0], [410, .85], [430, .95], [590, .95], [610, .85], [630, .62], [656, .27], [680, .1], [700, .02], [710, 0]]));
export const CLEAR_WINDOW = spectrum(curve([[380, 0], [400, .9], [420, .97], [680, .97], [700, .5], [710, 0]]));
// source: ESTIMATE, typical Bayer filter curves
export const bayer = (peak: number, window: Spectrum): [Spectrum, Spectrum, Spectrum] => {
  const channel = (f: (nm: number) => number) => times(spectrum(f), window).map(x => x * peak);
  return [channel(R), channel(G), channel(B)];
};
export const silicon = (peak: number, thick = false) => spectrum(curve(([[320, .3], [350, .5], [400, .78], [450, .92], [500, .98], [550, 1], [600, .99], [650, .95], [700, .88], [750, .78], [800, .66], [850, .53], [900, .38], [950, .22], [1000, .09], [1100, 0]] as const)
  .map(([nm, q]) => [nm, peak * (thick && nm > 600 ? pow(q, .25) : q)] as const)));
export const box = (from: number, to: number, share = 1) => spectrum(nm => share * clamp((nm + 5 - from) / 10, 0, 1) * clamp((to - nm + 5) / 10, 0, 1));

type SquareMetres = number;
export function area(o: Optics): SquareMetres {
  const d = o.apertureM, e = o.obstruction ?? 0;
  return Math.PI / 4 * d * d * (1 - e * e) - (o.vanes ? o.vanes.count * o.vanes.widthM * d * (1 - e) / 2 : 0);
}
export const fNumber = (o: Optics) => o.focalM / o.apertureM;
export const pixelArcsec = (g: Gear) => g.sensor.pixelUm * 1e-6 / g.optics.focalM * 648000 / Math.PI;
export const fieldDeg = (g: Gear): [number, number] => [g.sensor.width, g.sensor.height].map(n => 2 * Math.atan(n * g.sensor.pixelUm * 1e-6 / 2 / g.optics.focalM) * 180 / Math.PI) as [number, number];
export function answer(g: Gear): Spectrum[] {
  const t = g.optics.transmission;
  return g.sensor.qe.map(q => q.map((x, i) => x * (typeof t === 'number' ? t : t[i]!) * (g.filter?.through[i] ?? 1)));
}
export const darkRate = (s: Sensor, airC: number, warm = 8) => s.darkE * pow(2, ((s.cooledC ?? airC + warm) - s.darkAtC) / s.darkDoublesC);

const FULL_FRAME: Sensor = {
  name: '24 megapixel full frame', width: 6000, height: 4000, pixelUm: 5.93, qe: bayer(.62, STOCK_WINDOW),
  gains: [{ label: 'ISO 1600', readE: 1.6, fullE: 5900, ePerStep: .36 }, { label: 'ISO 3200', readE: 1.4, fullE: 2950, ePerStep: .18 }, { label: 'ISO 100', readE: 6, fullE: 95000, ePerStep: 5.8 }],
  bits: 14, offset: 512, darkE: .06, darkAtC: 20, darkDoublesC: 6, uneven: .005,
};
const lens = (focalMm: number, f: number, blurUm: number, transmission = .85, cornerStops = 1): Optics => ({ focalM: focalMm / 1000, apertureM: focalMm / 1000 / f, transmission, blurUm, cornerStops, wide: true });
// source: ESTIMATE, rounded published sensor specs
export const GEAR = {
  phone: {
    name: 'Phone, main camera', optics: { ...lens(6.9, 1.8, .9, .8, 1), }, longestS: 30, mount: { kind: 'fixed' },
    sensor: { name: '12 megapixel, 2.4 um binned', width: 4032, height: 3024, pixelUm: 2.44, qe: bayer(.7, STOCK_WINDOW), gains: [{ label: 'night', readE: 1.5, fullE: 2500, ePerStep: .6 }], bits: 12, offset: 64, darkE: .15, darkAtC: 20, darkDoublesC: 6, uneven: .01 },
  },
  camera24: { name: 'Full-frame camera, 24 mm f/1.8', optics: lens(24, 1.8, 3.5), sensor: FULL_FRAME, mount: { kind: 'fixed' }, longestS: 900 },
  camera14: { name: 'Full-frame camera, 14 mm f/2.8', optics: lens(14, 2.8, 3.5), sensor: FULL_FRAME, mount: { kind: 'fixed' }, longestS: 900 },
  camera50: { name: 'Full-frame camera, 50 mm f/2.8', optics: lens(50, 2.8, 2.5), sensor: FULL_FRAME, mount: { kind: 'fixed' }, longestS: 900 },
  camera200: { name: 'Full-frame camera, 200 mm f/2.8, star tracker', optics: lens(200, 2.8, 3, .85, .7), sensor: FULL_FRAME, mount: { kind: 'tracked', errorArcsec: 3 }, longestS: 600 },
  newton: {
    name: '150 mm f/5 reflector, cooled colour camera', longestS: 1200, mount: { kind: 'tracked', errorArcsec: .8 },
    optics: { apertureM: .15, focalM: .75, obstruction: .33, transmission: .8, vanes: { count: 4, widthM: .001 }, blurUm: 2, cornerStops: .3 },
    sensor: { name: '26 megapixel APS-C, cooled', width: 6248, height: 4176, pixelUm: 3.76, qe: bayer(.8, CLEAR_WINDOW), gains: [{ label: 'gain 100', readE: 1.5, fullE: 19000, ePerStep: .29 }, { label: 'gain 0', readE: 3.3, fullE: 50000, ePerStep: .77 }], bits: 16, offset: 500, darkE: .0005, darkAtC: -10, darkDoublesC: 6, cooledC: -10, uneven: .003 },
  },
  metre: {
    name: '1 m telescope, r filter', longestS: 1200, mount: { kind: 'tracked', errorArcsec: .3 }, filter: { name: 'r', through: box(552, 691, .95) },
    optics: { apertureM: 1, focalM: 8, obstruction: .35, transmission: .7, vanes: { count: 4, widthM: .01 }, blurUm: 3 },
    sensor: { name: '4k CCD', width: 4096, height: 4096, pixelUm: 15, qe: [silicon(.9)], gains: [{ label: 'slow', readE: 5, fullE: 100000, ePerStep: 1.6 }], bits: 16, offset: 1000, darkE: .001, darkAtC: -100, darkDoublesC: 6, cooledC: -100 },
  },
  space: {
    name: '2.4 m space telescope, V', longestS: 1800, mount: { kind: 'space', errorArcsec: .004 }, filter: { name: 'V', through: box(500, 590, .9) },
    optics: { apertureM: 2.4, focalM: 62, obstruction: .33, transmission: .45, vanes: { count: 4, widthM: .026, turnDeg: 45 }, blurUm: 5 },
    sensor: { name: 'CCD', width: 4096, height: 4096, pixelUm: 15, qe: [silicon(.8)], gains: [{ label: 'gain 2', readE: 4, fullE: 84700, ePerStep: 2 }], bits: 16, offset: 2000, darkE: .0127, darkAtC: -80, darkDoublesC: 6, cooledC: -80 },
  },
} as const satisfies Record<string, Gear>;
export type GearName = keyof typeof GEAR;
