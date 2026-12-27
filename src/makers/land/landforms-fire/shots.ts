/** The places of the old pictures (landforms-fire/views.ts): which landform, its look and climate, where the camera stood, and which light. */
import { fbm, smooth } from '../planet-lava/fast.ts';
import { AIR, type AirKind } from '../planet-surfaces/air.ts';
import type { AshSpec } from '../planet-lava/scene-ash.ts';
import type { Vent } from '../planet-lava/scene-land.ts';
import { MAT, type Patch } from './page.ts';
import { type Clim, type Disc, EARTHLOOK, type Look } from './scene.ts';
import * as F from './forms/index.ts';
import * as R from './forms/rock.ts';
import * as H from './forms/hot.ts';
import * as O from './forms/worlds.ts';
import * as M from './forms/more.ts';
import * as J from './forms/join.ts';
import { type Throw, jets } from './gas.ts';

const unit = (a: number[]) => { const l = Math.hypot(...a); return a.map(x => x / l); };
export interface Shot {
  page: () => Patch; far: (x: number, y: number) => number; farSize?: number; clim: Clim; bare?: number; years?: number; look?: Partial<Look>;
  /** Metres above the ground at that point. */ eye: number[]; at: number[]; fov: number; sun: number; az: number; ev?: number; W?: number; H?: number;
  haze?: number; air?: AirKind; flux?: number; steam?: Vent[]; wind?: number[]; steamBox?: number; steamTop?: number; night?: number; planetR?: number; mid?: number; after?: (p: Patch) => void; black?: boolean; abs?: boolean; clear?: number; /** Stand on the highest spot within this radius of `eye`. */ perch?: number; /** ... that sees `at`. */ sees?: boolean; lamps?: number[]; /** Under water: loss per m by band, and the colour of its own faint light. */ sea?: { beta: number[]; glow: number[] };
  /** An eruption in progress: the ash column of planet-lava, and ground-hugging flows [start azimuth in degrees, run in m, height of their cloud in m]. */ ash?: { spec: Omit<AshSpec, 'vent'>; box: [number, number, number, number, number, number]; dx: number; runs: [number, number, number][] };
  tstar?: number; add?: number; disc?: Disc; stars?: number;
  /** Thrown gas, ice or water: a box in m around a centre, and the throws (z is added to the ground there). */ gas?: Gas | (() => Gas);
}
export interface Gas { box: [number, number, number, number, number, number]; dx: number; throws: Throw[]; g: number; o?: Parameters<typeof jets>[3]; curl: number; l: number; alb?: number[]; sunG?: number }
// ---- the solved pages: name, version (raise it when the recipe changes), recipe
const S1: F.Strato = { seed: 4, size: 24000, epochs: 12, ash: 230, reach: 2400, rest: 0.05, wind: [5, 2], end: 0.05, young: 5, crater: 260 };
const pg = (_name: string, _version: number, make: () => Patch) => make;
const strato = pg('strato', 3, () => F.strato(S1));
const cinder = pg('cinder', 4, () => F.cinder({ seed: 11, size: 6000 }));
const lake = pg('caldera-lake', 3, () => F.lakeCaldera({ ...S1, seed: 9, ash: 210, r: 3900, drop: 1250, years: 7000 }));
const helens = pg('helens', 3, () => F.helens({ ...S1, seed: 21, ash: 250, dir: 1.9 }));
const shield = pg('shield', 2, () => F.shield({ seed: 5, size: 60000, H: 2300, R: 26000, rift: 0.5, flows: 46, g: 9.81 }));
const maar = pg('maar', 2, () => F.maar({ seed: 14, size: 9000, r: 620 }));
const causeway = pg('causeway', 1, () => R.causeway({ seed: 3, size: 140 }));
const neck = pg('neck', 1, () => R.neck({ seed: 6, size: 7000, H: 480 }));
const granite = pg('granite', 3, () => R.domes({ seed: 8, size: 9000, H: 900 }));
const traps = pg('traps', 3, () => R.traps({ seed: 5, size: 26000, H: 900, time: 1.2 }));
const spring = pg('spring', 2, () => H.spring({ seed: 2, size: 420, R: 48 }));
const terrace = pg('terraces', 7, () => H.terraces({ seed: 7, size: 60, H: 7.5 }));
const olympus = pg('olympus', 2, () => O.olympus({ seed: 12, size: 840000, H: 21500, R: 300000 }));
const pancakes = pg('pancakes', 2, () => O.pancakes({ seed: 4, size: 110000 }));
const patera = pg('patera', 2, () => O.patera({ seed: 6, size: 170000, R: 21000 }));
const iceMount = pg('ice-mount', 1, () => O.iceMount({ seed: 3, size: 400000, R: 76000, H: 4300 }));
const stripes = pg('stripes', 1, () => O.stripes({ seed: 5, size: 170000 }));
const TV: [number, number][] = [[-9000, 3000], [14000, 17000]], triton = pg('triton', 3, () => O.triton({ seed: 8, size: 120000, vents: TV, wind: 0.5 }));
const VACUUM: AirKind = { top: 1000, ray: 0, hr: 100, mie: 0, hm: 100, mieSlope: 0, ssa: () => 1, g: 0, ozone: 0, ground: 0 };
const none: Clim = { tree: -1e6, snow: 1e9, lush: 0 }, same = (c: number[]) => Object.fromEntries(Object.keys(EARTHLOOK.col).map(k => [k, c])) as Record<number, number[]>;
const MARSLOOK: Partial<Look> = { col: { ...same([0.20, 0.13, 0.082]), [MAT.lava]: [0.17, 0.112, 0.073], [MAT.soil]: [0.225, 0.145, 0.09], [MAT.tuff]: [0.13, 0.078, 0.05] }, beds: [[0.13, 0.08, 0.05], [0.10, 0.063, 0.042], [0.17, 0.10, 0.06]], bed: 180, block: 6, ropy: 0, red: [0.2, 0.125, 0.077] };
const VENUSLOOK: Partial<Look> = { col: { ...same([0.10, 0.092, 0.082]), [MAT.lava]: [0.11, 0.1, 0.088] }, block: 4, ropy: 0, red: [0.12, 0.09, 0.07] };
const IOLOOK: Partial<Look> = { col: { ...same([0.56, 0.49, 0.24]), [MAT.sulphur]: [0.55, 0.485, 0.255], [MAT.frost]: [0.74, 0.70, 0.56], [MAT.lava]: [0.035, 0.028, 0.02], [MAT.tuff]: [0.33, 0.24, 0.09], [MAT.rock]: [0.50, 0.42, 0.20] }, beds: [[0.38, 0.28, 0.10], [0.24, 0.17, 0.07], [0.52, 0.42, 0.18]], bed: 260, red: [0.36, 0.15, 0.065], block: 5, ropy: 0 };
const PLUTOLOOK: Partial<Look> = { col: { ...same([0.42, 0.44, 0.45]), [MAT.ice]: [0.40, 0.41, 0.41], [MAT.frost]: [0.66, 0.65, 0.61] }, red: [0.27, 0.15, 0.085], block: 6 };
const ENCELOOK: Partial<Look> = { col: { ...same([0.86, 0.88, 0.90]), [MAT.frost]: [0.86, 0.88, 0.90] }, red: [0.52, 0.66, 0.70], block: 5 };
const TRITONLOOK: Partial<Look> = { col: { ...same([0.74, 0.68, 0.62]), [MAT.frost]: [0.76, 0.69, 0.63] }, red: [0.27, 0.20, 0.165], block: 5 };
const slot = (i: number, y: number, len: number, v: number, k: number): Throw => ({ x: O.stripeX(i, y, 5), y, z: 0, v, dv: 0.35, cone: 0.13, r: 250, k, line: [(O.stripeX(i, y + len / 2, 5) - O.stripeX(i, y - len / 2, 5)), len], tilt: [0.10 * Math.sin(y * 0.0007 + i), 0.14 * Math.cos(y * 0.0004 + 2 * i)] });
const atoll = pg('atoll', 1, () => M.atoll({ seed: 5, size: 26000, R: 6800 }));
const chain = pg('chain', 3, () => M.chain({ seed: 9, size: 200000 }));
const fissure = pg('fissure', 1, () => M.fissure({ seed: 13, size: 8000 }));
const geyser = pg('geyser', 1, () => M.geyser({ seed: 3, size: 170 }));
const SOL = { seed: 4, size: 64 }, solfatara = pg('solfatara', 2, () => M.solfatara(SOL).p);
const tube = pg('tube', 2, () => M.tube({ seed: 5, size: 640 }));
const corona = pg('corona', 1, () => M.corona({ seed: 7, size: 900000, R: 130000 }));
const tessera = pg('tessera', 1, () => M.tessera({ seed: 2, size: 300000 }));
const ISLE: Partial<Look> = { treeH: 11, water: { deep: [0.006, 0.028, 0.062], clear: [0.42, 0.062, 0.032], rough: 0.05, wave: 14 } };
const island = pg('island', 2, () => J.island({ seed: 6, size: 22000 }));
const HOTC = { seed: 5, size: 9000 }, hotCaldera = pg('hot-caldera', 1, () => J.hotCaldera(HOTC).p);
const smoker = pg('smoker', 2, () => J.smoker({ seed: 3, size: 26 })), spine = pg('spine', 1, () => J.spine({ seed: 7, size: 2600 }));
const tuff = pg('tuff', 2, () => R.tuffCone({ seed: 9, size: 7000, r: 640 }));
const sill = pg('sill', 1, () => R.sill({ seed: 4, size: 2400, thick: 32 }));
const layered = pg('layered', 1, () => R.layered({ seed: 3, size: 7000, H: 950 }));
// Country rock of dark basalt: cut faces are stacked flows and red cinder, not pale beds.
const BASALT: Partial<Look> = { col: { ...EARTHLOOK.col, [MAT.tuff]: [0.098, 0.088, 0.078], [MAT.gravel]: [0.10, 0.092, 0.082], [MAT.soil]: [0.105, 0.078, 0.054], [MAT.rock]: [0.09, 0.08, 0.07] }, beds: [[0.082, 0.075, 0.068], [0.105, 0.094, 0.083], [0.07, 0.064, 0.058], [0.125, 0.085, 0.064], [0.092, 0.083, 0.074]], bed: 14, ropy: 0.55 };
const DESERT: Partial<Look> = { col: { ...EARTHLOOK.col, [MAT.soil]: [0.33, 0.215, 0.125], [MAT.gravel]: [0.22, 0.155, 0.105], [MAT.dike]: [0.105, 0.078, 0.058] }, grass: [0.17, 0.155, 0.085], rocks: 0.25 };
const STEPS: Partial<Look> = { col: { ...EARTHLOOK.col, [MAT.dike]: [0.10, 0.082, 0.066], [MAT.soil]: [0.14, 0.095, 0.06] }, red: [0.2, 0.075, 0.045], grass: [0.12, 0.115, 0.05] };
const POOL: Partial<Look> = { water: { deep: [0.012, 0.075, 0.16], clear: [0.42, 0.055, 0.02], rough: 0.012 } };
const SILICA: Partial<Look> = { col: { ...EARTHLOOK.col, [MAT.sinter]: [0.74, 0.71, 0.65] }, red: [0.5, 0.33, 0.2], water: { deep: [0.12, 0.42, 0.50], clear: [4.5, 2.2, 2.0], rough: 0.006 } };
const MOSS: Partial<Look> = { ...BASALT, grass: [0.125, 0.135, 0.062], ropy: 0.1 };
const MUDDY: Partial<Look> = { col: { ...EARTHLOOK.col, [MAT.mud]: [0.36, 0.33, 0.29], [MAT.sulphur]: [0.66, 0.56, 0.13] }, red: [0.36, 0.17, 0.085], rocks: 0.2 };
// ---- the shots
const green: Clim = { tree: 820, snow: 1800, lush: 1 }, dry: Clim = { tree: 300, snow: 9000, lush: 0.42 }, wet: Clim = { tree: 900, snow: 9000, lush: 1 };
export const SHOTS: Record<string, Shot> = {
  'strato-air': { page: strato, far: F.country(4), clim: green, eye: [-5200, -8200, 1500], at: [0, 0, -700], fov: 44, sun: 24, az: 4.6 },
  'strato-ground': { page: strato, far: F.country(4), clim: green, eye: [2600, -8200, 2.5], perch: 900, clear: 170, at: [0, 0, -750], fov: 46, sun: 21, az: 4.4 },
  'cinder-air': { page: cinder, far: F.country(11, 0.6), clim: dry, eye: [-900, -2500, 800], at: [0, -200, -60], fov: 44, sun: 26, az: 4.5 },
  'cinder-ground': { page: cinder, far: F.country(11, 0.6), clim: dry, eye: [650, -1050, 2], perch: 120, clear: 190, at: [20, 150, 40], fov: 48, sun: 23, az: 4.3 },
  'caldera-lake-air': { page: lake, far: F.country(9), clim: { tree: 1500, snow: 1500, lush: 1 }, eye: [2600, -6600, 2100], at: [-200, 0, -300], fov: 50, sun: 34, az: 4.4 },
  'caldera-lake-ground': { page: lake, far: F.country(9), clim: { tree: 1500, snow: 1500, lush: 1 }, eye: [500, -4000, 20], perch: 900, sees: true, clear: 300, at: [-300, 300, 8], fov: 60, sun: 30, az: 4.6 },
  'helens-air': { page: helens, far: F.country(21), clim: { tree: 900, snow: 1700, lush: 1 }, years: 60, eye: [-3300, 8600, 1500], at: [0, 600, -300], fov: 46, sun: 28, az: 5.2 },
  'helens-ground': { page: helens, far: F.country(21), clim: { tree: 900, snow: 1700, lush: 1 }, years: 60, eye: [-1900, 6200, 14], perch: 700, clear: 80, at: [0, 300, -100], fov: 40, sun: 26, az: 5.0 },
  'shield-air': { page: shield, look: BASALT, far: F.country(5, 0.4), clim: wet, years: 9000, eye: [-9000, -24000, 6500], at: [500, 0, -500], fov: 48, sun: 30, az: 4.4 },
  'shield-summit': { page: shield, look: BASALT, far: F.country(5, 0.4), clim: wet, years: 9000, eye: [-3800, -3600, 1300], at: [300, 200, -300], fov: 50, sun: 26, az: 4.4 },
  'maar-air': { page: maar, far: F.country(14, 0.45), clim: { ...wet, tree: 700 }, eye: [700, -2300, 850], at: [-150, 150, -60], fov: 52, sun: 32, az: 4.4 },
  'maar-ground': { page: maar, far: F.country(14, 0.45), clim: { ...wet, tree: 700 }, eye: [250, -660, 2.5], perch: 90, clear: 60, at: [-60, 300, -20], fov: 62, sun: 30, az: 4.4 },
  'causeway-ground': { page: causeway, far: (_x, y) => (y < 60 ? -30 : 60 + 0.05 * y), farSize: 60000, clim: { tree: 400, snow: 9000, lush: 0.5, sea: 0.35 }, look: { grain: 0.5, bed: 5, beds: [[0.10, 0.09, 0.08], [0.075, 0.07, 0.064], [0.15, 0.10, 0.075]], water: { deep: [0.008, 0.03, 0.045], clear: [0.55, 0.16, 0.15], rough: 0.09 } }, eye: [9, -34, 3.2], at: [2, 6, 2], fov: 58, sun: 27, az: 3.75 },
  'causeway-air': { page: causeway, far: (_x, y) => (y < 60 ? -30 : 60 + 0.05 * y), farSize: 60000, clim: { tree: 400, snow: 9000, lush: 0.5, sea: 0.35 }, look: { grain: 0.5, bed: 5, beds: [[0.10, 0.09, 0.08], [0.075, 0.07, 0.064], [0.15, 0.10, 0.075]], water: { deep: [0.008, 0.03, 0.045], clear: [0.55, 0.16, 0.15], rough: 0.09 } }, eye: [30, -62, 34], at: [0, 6, 0], fov: 50, sun: 34, az: 3.7 },
  'neck-air': { page: neck, far: F.country(6, 0.3), clim: { tree: -900, snow: 9000, lush: 0.35 }, look: DESERT, eye: [1100, -1900, 420], at: [100, 0, 60], fov: 46, sun: 20, az: 4.3 },
  'neck-ground': { page: neck, far: F.country(6, 0.3), clim: { tree: -900, snow: 9000, lush: 0.35 }, look: DESERT, eye: [-500, -1900, 2], at: [0, 0, 60], fov: 46, sun: 16, az: 4.5 },
  'granite-air': { page: granite, far: F.country(8), clim: { tree: 2600, snow: 9000, lush: 1 }, look: { treeH: 16 }, eye: [-1900, -4200, 900], at: [0, 200, -300], fov: 50, sun: 34, az: 4.5 },
  'traps-air': { page: traps, look: STEPS, far: (x, y) => 900 + 0.012 * y + 200 * fbm(x, y, 5, 9000, 5, 0.5, 60), clim: { tree: 300, snow: 9000, lush: 0.75 }, eye: [600, -11000, 450], at: [0, -3000, -300], fov: 55, sun: 28, az: 4.2 },
  'spring-air': { page: spring, far: () => -1.5, farSize: 20000, clim: { tree: 0, snow: 9000, lush: 0.6 }, look: POOL, eye: [35, -150, 85], at: [0, 6, 0], fov: 52, sun: 48, az: 4.6 },
  'spring-ground': { page: spring, far: () => -1.5, farSize: 20000, clim: { tree: 0, snow: 9000, lush: 0.6 }, look: POOL, eye: [16, -64, 6], at: [0, -8, 0], fov: 62, sun: 40, az: 4.5 },
  'terraces-ground': { page: terrace, far: (x, y) => 7.5 * smooth(58, 6, Math.hypot(x, y - 27.6)) + 6 * smooth(30, 200, y), farSize: 20000, clim: { tree: 0, snow: 9000, lush: 0.6 }, look: SILICA, eye: [-8, -21, 7], at: [1, -3, -1], fov: 60, ev: -0.6, sun: 36, az: 4.3 },
  'olympus-air': { page: olympus, far: (x, y) => 120 * fbm(x, y, 12, 60000, 5, 0.5, 2000), farSize: 4.2e6, clim: none, look: MARSLOOK, air: AIR.mars!, flux: 590, haze: 0, black: true, night: 1, stars: 0.3, planetR: 3.39e6, abs: true, eye: [-150000, -470000, 125000], at: [10000, -40000, 2000], fov: 46, sun: 11, az: 4.6, add: 60 },
  'olympus-scarp': { page: olympus, far: (x, y) => 120 * fbm(x, y, 12, 60000, 5, 0.5, 2000), farSize: 4.2e6, clim: none, look: MARSLOOK, air: AIR.mars!, flux: 590, haze: 0.12, planetR: 3.39e6, eye: [-90000, -345000, 6500], at: [40000, -250000, 0], fov: 55, sun: 18, az: 3.9, add: 60 },
  'pancakes-air': { page: pancakes, far: (x, y) => 90 * fbm(x, y, 4, 24000, 4, 0.5, 600), farSize: 8e5, clim: none, look: VENUSLOOK, tstar: 3000, flux: 200, haze: 0.5, planetR: 6.05e6, eye: [2000, -46000, 15000], at: [5000, 2000, -2500], fov: 50, sun: 12, az: 4.6, add: 40 },
  'patera-air': { page: patera, far: (x, y) => 260 * smooth(0.0, 0.05, 0.2 * fbm(x, y, 8, 5e4, 4, 0.5, 600)), farSize: 1.2e6, clim: none, look: IOLOOK, air: VACUUM, flux: 50, black: true, haze: 0, night: 1, planetR: 1.82e6, eye: [-26000, -76000, 36000], at: [4000, 16000, 0], fov: 58, sun: 25, az: 4.6, add: 60, stars: 0.5, disc: { dir: unit([0.62, 0.90, -0.02]), r: 0.17, seed: 1, cols: [[0.62, 0.52, 0.40], [0.42, 0.28, 0.18], [0.70, 0.62, 0.50], [0.50, 0.36, 0.25], [0.66, 0.57, 0.46]] },
    gas: { box: [-95000, 20000, -1000, 190000, 190000, 100000], dx: 1500, throws: [{ x: -28000, y: 105000, z: 0, v: 520, dv: 0.06, cone: 0.95, r: 2500, k: 5.5e6 }], g: 1.8, o: { n: 160000 }, curl: 0.12, l: 20000, alb: [0.86, 0.92, 0.99], sunG: 0.25 } },
  'ice-mount-air': { page: iceMount, far: (x, y) => 420 * fbm(x, y, 3, 70000, 5, 0.5, 1500), farSize: 2.2e6, clim: none, look: PLUTOLOOK, air: VACUUM, flux: 0.9, black: true, haze: 0, night: 1, stars: 1, disc: { dir: unit([-0.45, 0.88, 0.05]), r: 0.032, seed: 2, cols: [[0.24, 0.23, 0.22], [0.2, 0.185, 0.17], [0.27, 0.26, 0.25]] }, planetR: 1.188e6, eye: [-60000, -190000, 70000], at: [6000, 0, -6000], fov: 48, sun: 13, az: 4.9, add: 70 },
  'stripes-air': { page: stripes, far: (x, y) => 160 * fbm(x, y, 5, 14000, 3, 0.5, 600), farSize: 4e5, clim: none, look: ENCELOOK, air: VACUUM, flux: 15, black: true, haze: 0, night: 1, stars: 1, planetR: 2.52e5, eye: [-35000, -82000, 30000], at: [4000, 10000, 3000], fov: 56, sun: 17, az: 0.7, ev: -0.55, add: 40,
    gas: { box: [-85000, -70000, -500, 170000, 140000, 90000], dx: 1000, throws: [0, 1, 2, 3].flatMap(i => [-44000, -26000, -9000, 8000, 24000, 41000].map((y, j) => slot(i, y + 3000 * Math.sin(i * 7 + j * 3), 5000 + 7000 * ((i * 3 + j * 5) % 4) / 3, 105 + 22 * ((i + j) % 3), 8e3 * (0.3 + ((i * 5 + j * 7) % 5) / 3)))), g: 0.113, o: { n: 45000 }, curl: 0.25, l: 9000, sunG: 0.72 } },
  'triton-air': { page: triton, far: (x, y) => 150 * fbm(x, y, 8, 26000, 3, 0.5, 600), farSize: 1e6, clim: none, look: TRITONLOOK, air: VACUUM, flux: 1.5, black: true, haze: 0, night: 1, stars: 1, ev: -1, planetR: 1.353e6, eye: [-26000, -26000, 7000], at: [6000, 8000, 1800], fov: 50, sun: 17, az: 5.0, add: 40, disc: { dir: unit([-0.18, 0.95, 0.17]), r: 0.066, seed: 4, cols: [[0.13, 0.26, 0.5], [0.17, 0.32, 0.56], [0.11, 0.22, 0.46]] },
    gas: { box: [-14000, -3000, -200, 66000, 52000, 11500], dx: 330, throws: TV.map(([x, y]) => ({ x, y, z: 0, v: 170, dv: 0.03, cone: 0.02, r: 160, k: 2.6e4 })), g: 0.78, o: { n: 14000, steps: 900, wind: [13, 7], stop: 8000, life: 5200, seed: 3 }, curl: 0.35, l: 3500, alb: [0.55, 0.47, 0.40], sunG: 0.4 } },
  'spring-wide': { page: hotCaldera, far: (x, y) => 260 + 0.8 * F.country(5, 1)(x, y), clim: { tree: 900, snow: 9000, lush: 0.95 }, look: { ...POOL, treeH: 13 }, eye: [150, -2250, 190], at: [330, -1500, -40], fov: 52, sun: 42, az: 4.3 },
  'eruption-air': { page: strato, far: F.country(4), clim: { ...green, snow: 9000 }, eye: [-6800, -13500, 700], at: [900, 0, 2300], abs: false, fov: 46, sun: 26, az: 4.5, haze: 0.4,
    ash: { spec: { seed: 7, top: 6800, r0: 230, spread: 1700, wind: [2600, 500], t: 130, puffs: 900, ext: 0.02 }, box: [-5600, -8200, -1900, 13800, 13400, 10400], dx: 48, runs: [[200, 5600, 900], [248, 3900, 700]] } },
  'island-air': { page: island, far: () => -1500, clim: { tree: 1500, snow: 9000, lush: 1, sea: 0 }, years: 30000, look: { ...BASALT, ...ISLE }, eye: [1500, -11500, 3300], at: [-200, -400, -100], abs: true, fov: 50, sun: 36, az: 4.3, haze: 0.4 },
  'hot-caldera-air': { page: hotCaldera, far: (x, y) => 260 + 0.8 * F.country(5, 1)(x, y), clim: { tree: 900, snow: 9000, lush: 0.95 }, look: { ...POOL, treeH: 13 }, eye: [-150, -3150, 330], at: [100, -900, -90], fov: 56, sun: 36, az: 4.3,
    gas: () => ({ box: [-1000, -2700, -40, 2600, 2300, 420], dx: 11, throws: J.hotCaldera(HOTC).springs.slice(0, 12).map(([x, y, r]) => ({ x, y, z: 1, v: 3.4, dv: 0.4, cone: 0.3, r: 0.8 * r, k: 0.9 * r })), g: 0.03, o: { n: 9000, life: 110, steps: 200, wind: [2.6, 1], drag: 0.03 }, curl: 0.8, l: 90, sunG: 0.1 }) },
  'spine-air': { page: spine, far: (x, y) => -0.36 * Math.max(0, Math.min(3000, Math.hypot(x, y + 130) - 936)), clim: none, eye: [-60, -1000, 230], at: [0, 0, -190], fov: 46, sun: 24, az: 4.5 },
  'smoker-ground': { page: smoker, far: () => 0, farSize: 2000, clim: none, look: { col: { ...EARTHLOOK.col, [MAT.dike]: [0.055, 0.056, 0.055], [MAT.dome]: [0.21, 0.17, 0.115] }, red: [0.36, 0.16, 0.05], block: 0.05 }, air: { ...VACUUM }, flux: 1e-6, black: true, haze: 0, sun: 5, az: 0, mid: 12, eye: [-1.8, -8.5, 3.6], at: [0.6, -0.4, 1.4], fov: 66, sea: { beta: [0.085, 0.034, 0.028], glow: [0.10, 0.75, 1.0] }, lamps: [-5.5, -9.5, 9.5, 0.40, 0.72, -0.57, 9e4, 1.05e5, 1.1e5, 0.05, 3.6, -9.6, 8.4, -0.15, 0.80, -0.58, 7e4, 8.2e4, 8.6e4, 0.05],
    gas: { box: [-6, -3, 0, 16, 14, 15], dx: 0.085, throws: J.STACKS.map(([x, y, H], i) => ({ x, y, z: 0.15, v: 1.3 + 0.1 * H, dv: 0.25, cone: 0.10, r: 0.09, k: 0.9 - 0.12 * i })), g: 0.02, o: { n: 60000, life: 9, steps: 260, wind: [0.28, 0.1], drag: 0.13, pulse: 0.4 }, curl: 0.95, l: 0.9, alb: [0.10, 0.10, 0.10], sunG: 0 } },
  'tuff-air': { page: tuff, far: (x, y) => 0.028 * (y + 480) + 60 * Math.max(0, fbm(x, y, 9, 5000, 6, 0.5, 60)) * smooth(-500, 3000, y) - 60 * smooth(-400, -2500, y), clim: { tree: 60, snow: 9000, lush: 0.62, sea: 0 }, look: ISLE, eye: [-1500, -1500, 640], at: [60, 60, 0], abs: true, fov: 46, sun: 28, az: 3.9, haze: 0.5 },
  'sill-air': { page: sill, far: (_x, y) => 0.05 * Math.min(0, y) + (y > 0 ? 60 - 0.05 * Math.min(y, 1200) : 0), clim: { tree: 600, snow: 9000, lush: 0.5 }, look: { grain: 1.6 }, eye: [-330, -210, 42], at: [120, 40, 0], fov: 50, sun: 27, az: 3.6 },
  'layered-air': { page: layered, far: (x, y) => 900 * smooth(500, 1700, Math.abs(x)) * (0.8 + 0.4 * fbm(x, y, 3, 1600, 5, 0.5, 60)) - 30, clim: { tree: -800, snow: 1050, lush: 0.35, sea: 0 }, look: { dip: [0.22, 0.10], bed: 62, beds: [[0.30, 0.285, 0.25], [0.085, 0.082, 0.075], [0.24, 0.22, 0.185], [0.055, 0.055, 0.052], [0.33, 0.30, 0.25], [0.12, 0.11, 0.095]] }, eye: [250, -2500, 420], at: [900, 300, -200], fov: 54, sun: 27, az: 4.0 },
  'atoll-air': { page: atoll, far: () => -3800, clim: { tree: 400, snow: 9000, lush: 1, sea: 0 }, look: ISLE, eye: [-2500, -14500, 5200], at: [600, -600, 0], abs: true, fov: 50, sun: 52, az: 4.9, haze: 0.35 },
  'chain-air': { page: chain, far: () => -4200, clim: { tree: 1700, snow: 9000, lush: 1, sea: 0 }, years: 3000, look: { ...BASALT, ...ISLE }, eye: [-62000, -76000, 17000], at: [-2000, -4000, -2000], abs: true, fov: 50, sun: 20, az: 4.9, haze: 0.22 },
  'fissure-air': { page: fissure, far: F.country(13, 0.4), clim: { tree: -2000, snow: 9000, lush: 0 }, look: MOSS, after: p => { for (let q = 0; q < p.veg.length; q++) p.veg[q] = p.mat[q] === MAT.lava ? 0.42 : p.mat[q] === MAT.scoria ? 0.12 : 0.36; }, eye: [-900, -4300, 700], at: [150, 300, -60], fov: 50, sun: 22, az: 4.7 },
  'geyser-ground': { page: geyser, far: (x, y) => -0.006 * y + 14 * Math.max(0, fbm(x, y, 3, 900, 5, 0.5, 20)) * smooth(150, 700, Math.hypot(x, y)), farSize: 20000, clim: { tree: 400, snow: 9000, lush: 1 }, look: { ...POOL, treeH: 14 }, eye: [-14, -58, 2], at: [0, 0, 19], clear: 74, fov: 56, sun: 34, az: 4.3,
    gas: { box: [-22, -22, -1, 90, 62, 62], dx: 0.42, throws: [{ x: 0, y: 0, z: 0.6, v: 29.5, dv: 0.22, cone: 0.075, r: 0.9, k: 110 }, { x: 0, y: 0, z: 0.6, v: 21, dv: 0.45, cone: 0.17, r: 0.9, k: 60 }], g: 9.81, o: { n: 90000, wind: [6, 1.5], drag: 0.10, pulse: 0.5 }, curl: 0.75, l: 5, sunG: 0.1 } },
  'solfatara-ground': { page: solfatara, far: (_x, y) => 0.05 * y + 2.2 * smooth(6, 26, y), farSize: 9000, clim: { tree: 0, snow: 9000, lush: 0 }, look: MUDDY, eye: [-3.5, -16.5, 2.9], at: [-1.5, -5, -0.4], fov: 62, sun: 32, az: 4.4, gas: () => ({ box: [-30, -24, -1, 62, 58, 17], dx: 0.32, throws: M.solfatara({ ...SOL }).vents.map(([x, y], i) => ({ x, y, z: 0.2, v: 1.6 + 0.8 * ((i * 7) % 5) / 5, dv: 0.3, cone: 0.16, r: 0.28, k: 0.5 })), g: 0.05, o: { n: 16000, life: 16, steps: 160, wind: [1.7, 0.6], drag: 0.22, pulse: 0.5 }, curl: 0.7, l: 4, sunG: 0.1 }) },
  'tube-air': { page: tube, far: (x, y) => 5.5 * Math.exp(-(((x) / 60) ** 2)) - 0.02 * y, farSize: 30000, clim: { tree: 0, snow: 9000, lush: 0.3 }, look: { ...BASALT, ropy: 1 }, eye: [34, -150, 30], at: [0, -60, -5], fov: 56, sun: 48, az: 3.9 },
  'corona-air': { page: corona, far: (x, y) => 190 * fbm(x, y, 7, 70000, 4, 0.5, 3000), farSize: 4e6, clim: none, look: VENUSLOOK, tstar: 3000, flux: 200, haze: 0, planetR: 6.05e6, abs: true, eye: [-40000, -400000, 190000], at: [20000, 10000, 0], fov: 50, sun: 12, az: 4.7, add: 40, black: true, night: 1, stars: 0.2 },
  'tessera-air': { page: tessera, far: (x, y) => 60 * fbm(x, y, 2, 30000, 4, 0.5, 2000), farSize: 2e6, clim: none, look: VENUSLOOK, tstar: 3000, flux: 200, haze: 0.18, planetR: 6.05e6, abs: true, eye: [-20000, -150000, 62000], at: [0, -10000, 0], fov: 50, sun: 14, az: 4.7, add: 40 },
};
