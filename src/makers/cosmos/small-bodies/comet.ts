import { asin, atan2, cos, exp, pow10, sin, whole } from '../../../core/math/det';
import { carbonMonoxideIce, sublimation, waterIce } from '../../../core/physics/matter/sublimation';
import { irradianceWm2 } from '../../../core/physics/light/stellar';
import { boltzmannJK, lightSpeedMS, solarLuminosityW } from '../../../core/physics/constants';
import { bellDraw } from '../../../core/random/chain';
import { direction, faceOf } from '../../../core/math/geometry/cube';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import { add, cross, dot, fbm, len, scale, smooth, unit } from '../../land/terrain/noise';
import { AU } from '../../../universe/systems/record';
import { gravityM3KgS2 as G } from '../../../core/physics/orbits/period';
import { reach, waysRound, type Form } from './form';
import type { GrainMake } from './tails/makes';

// source: arXiv:1703.00928 table 26, Hale-Bopp gave 7.5 to 8.6 times as much dust as gas; arXiv:2409.13005, by the light of its dust beside its OH it stands in the highest 5 per cent of some 200 comets, which span more than two powers of ten: ESTIMATE, a normal draw of the logarithm whose middle and spread are fitted to both, held within .1 and 15; Rosetta, 67P gave .7 to 4
const DUST_TO_GAS = { middle: 1.45, spread: 1.04, least: .1, most: 15 } as const;
export const dustToGas = (seed: number) => Math.min(DUST_TO_GAS.most, Math.max(DUST_TO_GAS.least, DUST_TO_GAS.middle * exp(DUST_TO_GAS.spread * bellDraw(seed, 'small.dust'))));
// source: A'Hearn et al. 1984, A f rho, the light of dust beside that of a white disc; arXiv:1210.1228, at no phase it is 10^-25.43 cm for each OH a second in the mean of all comets; arXiv:2409.13005, 10^-24.2 in Hale-Bopp, in the highest 5 per cent, and the whole range is over two powers of ten; ESTIMATE of the spread between those two. The dustier by weight are the brighter
const DUST_LIGHT = { middle: -25.43, spread: .6, least: -27, most: -23.5 } as const;
export const dustLight = (seed: number) => .01 * pow10(Math.min(DUST_LIGHT.most, Math.max(DUST_LIGHT.least, DUST_LIGHT.middle + DUST_LIGHT.spread * bellDraw(seed, 'small.dust'))));
// source: the grains of Halley, a^-3.5 from .5 um to 1 mm
export const SPEED_MS = 80;
export const DUST_DENSITY = 800, GRAINS_M = [0.5e-6, 1e-3] as const;
const C_LIGHT = lightSpeedMS;
// source: typical quiet solar wind speed, m s^-1, and H2O and CO photodissociation lifetimes at 1 AU, s (Huebner et al. 1992)
export const SOLAR_WIND_MS = 4e5, WATER_LIFETIME_1AU_S = 8.6e4, CO_LIFETIME_1AU_S = 1.5e6;

export const THIN = 3 / (4 * DUST_DENSITY * Math.sqrt(GRAINS_M[0] * GRAINS_M[1]));
export function iceGives(watts: number): { kg: number; kelvin: number } {
  const flow = sublimation(waterIce, watts, 0.95);
  return { kg: flow.kgM2S, kelvin: flow.temperatureK };
}

// source: arXiv:2209.09985 (Harrington Pinto et al. 2022), CO to H2O molecules in comets within 2.5 au: .3 to 26 per cent, 3.3 in the middle and 6.4 in the mean, which a normal draw of the logarithm of this spread gives
const MONOXIDE = { middle: .033, spread: 1.15, least: .003, most: .26 } as const;
export const monoxideToWater = (seed: number) => Math.min(MONOXIDE.most, Math.max(MONOXIDE.least, MONOXIDE.middle * exp(MONOXIDE.spread * bellDraw(seed, 'small.monoxide'))));

// source: the same survey, CO2 to H2O within 2.5 au: 12 per cent in the middle; ESTIMATE of the spread, said there to be tighter than that of CO
const DIOXIDE = { middle: .12, spread: .6, least: .02, most: .4 } as const;
export const dioxideToWater = (seed: number) => Math.min(DIOXIDE.most, Math.max(DIOXIDE.least, DIOXIDE.middle * exp(DIOXIDE.spread * bellDraw(seed, 'small.dioxide'))));

// source: the same survey, the share is told of a comet near 1 au; so much open ice of CO beside that of water gives it there
let bare: number | undefined;
function monoxideArea(toWater: number): number {
  const watts = .96 * irradianceWm2(solarLuminosityW, AU);
  return toWater * (bare ??= iceGives(watts).kg / waterIce.moleculeKg / (sublimation(carbonMonoxideIce, watts, 0.95).kgM2S / carbonMonoxideIce.moleculeKg));
}

function coFlow(watts: number, toWater: number) {
  const { kgM2S, temperatureK } = sublimation(carbonMonoxideIce, watts, 0.95);
  return { kgM2S: monoxideArea(toWater) * kgM2S, temperatureK };
}

const totalFlow = (watts: number, toWater: number) => iceGives(watts).kg + coFlow(watts, toWater).kgM2S;

export const depthOver = (dustKg: number, radiusM: number) => dustKg / SPEED_MS * THIN * radiusM;

export const WIDE = 96;
export const TALL = 48;

export const openIce = (seed: number) => Math.min(0.4, Math.max(0.03, 0.1 * pow10(0.33 * bellDraw(seed, 'small.ice'))));

export const turnsBack = (watts: number, radiusM: number) =>
  SPEED_MS * SPEED_MS * C_LIGHT / (2 * THIN * watts) / radiusM;

const tilt = (j: number) => Math.PI * ((j + 0.5) / TALL - 0.5);
const at = (i: number, j: number): Vector3 => {
  const la = tilt(j), lo = 2 * Math.PI * (i + 0.5) / WIDE, cla = cos(la);
  return [cla * cos(lo), cla * sin(lo), sin(la)];
};

function spread(m: Float64Array, wide: number): Float64Array {
  const out = new Float64Array(m.length);
  const mid = new Float64Array(m.length);
  const step = Math.PI / TALL;
  const bell = (s: number, most: number) => {
    const n = Math.min(most, Math.ceil(2.5 * s));
    return Array.from({ length: 2 * n + 1 }, (_, k) => { const z = (k - n) / s; return exp(-0.5 * z * z); });
  };
  for (let j = 0; j < TALL; j++) {
    const w = bell(wide / Math.max(cos(tilt(j)), 0.05) / step, WIDE / 2);
    const n = w.length >> 1;
    const all = w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < WIDE; i++) {
      let a = 0;
      for (let k = -n; k <= n; k++) a += w[k + n]! * m[j * WIDE + (i + k + WIDE) % WIDE]!;
      mid[j * WIDE + i] = a / all;
    }
  }
  const w = bell(wide / step, TALL);
  const n = w.length >> 1;
  for (let j = 0; j < TALL; j++) {
    let all = 0;
    const from: [number, number, number][] = [];
    for (let k = -n; k <= n; k++) {
      const over = j + k < 0 || j + k >= TALL;
      const y = j + k < 0 ? -1 - j - k : j + k >= TALL ? 2 * TALL - 1 - j - k : j + k;
      const q = w[k + n]! * cos(tilt(y));
      from.push([y * WIDE, over ? WIDE / 2 : 0, q]);
      all += q;
    }
    for (let i = 0; i < WIDE; i++) {
      let a = 0;
      for (const [row, side, q] of from) a += q * mid[row + (i + side) % WIDE]!;
      out[j * WIDE + i] = a / all;
    }
  }
  return out;
}

const NEAR = 0.06;
const FAR = 0.4;

export interface TwoMaps { near: Float64Array; far: Float64Array }

export function patches(g: { seed: number; share: number }): TwoMaps {
  const n = WIDE * TALL;
  const h = Float64Array.from({ length: n }, (_, k) =>
    fbm(at(k % WIDE, Math.floor(k / WIDE)), 0.75, 1, 0.7, 0.05, g.seed % 65536 + 300, 0.1));
  const area = Float64Array.from({ length: n }, (_, k) => cos(tilt(Math.floor(k / WIDE))));
  const all = [...h.keys()].sort((a, b) => h[b]! - h[a]!);
  const whole = area.reduce((a, b) => a + b, 0);
  let sum = 0, over = 0;
  for (const k of all) {
    sum += area[k]!;
    over = h[k]!;
    if (sum >= g.share * whole) break;
  }
  const m = h.map(x => smooth(over - 0.12, over + 0.12, x));
  return { near: spread(m, NEAR), far: spread(m, FAR) };
}

interface Coarse { far: (d: Vector3) => number; p: Vector3[]; up: Vector3[] }
const shapeCache = new WeakMap<Form, Coarse>();
const sub = (a: Vector3, b: Vector3): Vector3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

function coarse(form: Form): Coarse {
  let c = shapeCache.get(form);
  if (c) return c;
  const N = 24, W = N + 1, t = new Float64Array(6 * W * W);
  for (let f = 0, k = 0; f < 6; f++) {
    for (let j = 0; j <= N; j++) {
      for (let i = 0; i <= N; i++, k++) {
        t[k] = reach(form, direction(f, 2 * i / N - 1, 2 * j / N - 1));
      }
    }
  }
  const far = (d: Vector3) => {
    const { face, u, v } = faceOf(d);
    const x = (u + 1) / 2 * N, y = (v + 1) / 2 * N;
    const i = Math.min(N - 1, Math.floor(x)), j = Math.min(N - 1, Math.floor(y));
    const s = x - i, q = y - j, k = (face * W + j) * W + i;
    return (t[k]! * (1 - s) + t[k + 1]! * s) * (1 - q) + (t[k + W]! * (1 - s) + t[k + W + 1]! * s) * q;
  };
  const p: Vector3[] = [], up: Vector3[] = [];
  for (let k = 0; k < WIDE * TALL; k++) {
    const d = at(k % WIDE, Math.floor(k / WIDE));
    const e1 = unit(cross(Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], d));
    const e2 = cross(d, e1);
    const on = (a: Vector3, s: number): Vector3 => {
      const q = unit([d[0] + s * a[0], d[1] + s * a[1], d[2] + s * a[2]]);
      return scale(q, far(q));
    };
    const n = unit(cross(sub(on(e1, 0.06), on(e1, -0.06)), sub(on(e2, 0.06), on(e2, -0.06))));
    p.push(scale(d, far(d)));
    up.push(dot(n, d) < 0 ? scale(n, -1) : n);
  }
  shapeCache.set(form, c = { far, p, up });
  return c;
}

export function sunlit(g: { form: Form; watts: number; monoxideToWater?: number }, sun: Vector3): TwoMaps {
  const { far, p, up } = coarse(g.form);
  const toWater = g.monoxideToWater ?? MONOXIDE.middle, most = totalFlow(0.96 * g.watts, toWater);
  const law = Array.from({ length: 33 }, (_, i) => most > 0 ? totalFlow(0.96 * g.watts * i / 32, toWater) / most : 0);
  const m = new Float64Array(WIDE * TALL);
  for (let i = 0; i < m.length; i++) {
    const a = p[i]!, n = up[i]!;
    let lit = Math.max(dot(n, sun), 0);
    for (let k = 1; k <= 10 && lit > 0; k++) {
      const q: Vector3 = [
        a[0] + 0.22 * k * sun[0] + 0.04 * n[0],
        a[1] + 0.22 * k * sun[1] + 0.04 * n[1],
        a[2] + 0.22 * k * sun[2] + 0.04 * n[2],
      ];
      const l = len(q);
      if (l < far(scale(q, 1 / l))) lit = 0;
    }
    const x = lit * 32, z = Math.min(31, Math.floor(x));
    m[i] = (law[z]! + (x - z) * (law[z + 1]! - law[z]!)) * dot(a, a);
  }
  return { near: spread(m, NEAR), far: spread(m, FAR) };
}

export function sampleEquirect(map: Float64Array, d: Vector3): number {
  const lat = asin(Math.max(-1, Math.min(1, d[2])));
  const lon = atan2(d[1], d[0]);
  const fx = ((lon / (2 * Math.PI) + 1) % 1) * WIDE - 0.5;
  const fy = (lat / Math.PI + 0.5) * TALL - 0.5;
  const x0 = Math.floor(fx), y0 = Math.floor(fy);
  const tx = fx - x0, ty = fy - y0;
  const ix0 = ((x0 % WIDE) + WIDE) % WIDE;
  const ix1 = (ix0 + 1) % WIDE;
  const iy0 = Math.max(0, Math.min(TALL - 1, y0));
  const iy1 = Math.max(0, Math.min(TALL - 1, y0 + 1));
  const a = map[iy0 * WIDE + ix0]! * (1 - tx) + map[iy0 * WIDE + ix1]! * tx;
  const b = map[iy1 * WIDE + ix0]! * (1 - tx) + map[iy1 * WIDE + ix1]! * tx;
  return a * (1 - ty) + b * ty;
}

export function dustBeta(starLuminosityW: number, starMassKg: number, grainRadiusM: number, densityKgM3 = DUST_DENSITY): number {
  // source: Burns, Lamy & Soter (1979), Icarus 40, 1-48, Q_pr ~ 1
  return 3 * starLuminosityW / (16 * Math.PI * C_LIGHT * G * starMassKg * densityKgM3 * grainRadiusM);
}

export interface CometTails {
  antiSun: Vector3;
  ionAxis: Vector3;
  ionAberrationRad: number;
  standoffM: number;
}

export interface CometState {
  address: string;
  seed: number;
  form: Form;
  radiusM: number;
  dayS: number;
  way: 1 | -1;
  starWatts: number;
  starKg: number;
  fromStarM: Vector3;
  velocityMs: Vector3;
  bodyAxes: readonly [Vector3, Vector3, Vector3];
  monoxideToWater?: number;
  dioxideToWater?: number;
  dustToGas?: number;
  dustLight?: number;
  grains?: GrainMake;
}

export interface CometActivity {
  readonly address: string;
  readonly distanceAu: number;
  readonly wattsWm2: number;
  readonly iceK: number;
  readonly openIceShare: number;
  readonly waterKgM2S: number;
  readonly gasKgS: number;
  readonly dustKgS: number;
  readonly composition: { readonly h2o: number; readonly co: number };
  readonly gasMs: number;
  readonly dustMs: number;
  readonly gasLivesM: number;
  readonly opticalDepth: number;
  readonly tails: CometTails;
  gasDensityAt(offsetM: Vector3): number;
  dustDensityAt(offsetM: Vector3): number;
  dustTailAt(grainM: number, ageS: number): Vector3;
}

const acrossStar = ({ fromStarM, velocityMs }: Pick<CometState, 'fromStarM' | 'velocityMs'>): Vector3 => { const out = unit(fromStarM); return add(velocityMs, scale(out, -dot(velocityMs, out))); };
// source: Biermann 1951, ions go with the stellar wind, so the tail leans by the comet's speed across it
export const ionAxis = (state: Pick<CometState, 'fromStarM' | 'velocityMs'>): Vector3 => unit(add(scale(unit(state.fromStarM), SOLAR_WIND_MS), scale(acrossStar(state), -1)));

function tailsOf(state: CometState, watts: number): CometTails {
  const { fromStarM, radiusM } = state, across = acrossStar(state);
  return {
    antiSun: unit(fromStarM), ionAxis: ionAxis(state),
    ionAberrationRad: atan2(len(across), SOLAR_WIND_MS), standoffM: turnsBack(watts, radiusM) * radiusM,
  };
}

export type DustOrbit = Pick<CometState, 'fromStarM' | 'velocityMs' | 'starWatts' | 'starKg'>;

// source: Finson & Probstein 1968, grains let go an age ago, to third order in the angle gone round since: a t^2 / 2 outward, w a t^3 / 3 behind
export function dustTail({ fromStarM, velocityMs, starWatts, starKg }: DustOrbit, grainM: number, ageS: number, densityKgM3 = DUST_DENSITY): Vector3 {
  const distanceM = len(fromStarM), out = scale(fromStarM, 1 / distanceM), across = add(velocityMs, scale(out, -dot(velocityMs, out)));
  const push = dustBeta(starWatts, starKg, grainM, densityKgM3) * G * starKg / (distanceM * distanceM);
  const age2 = ageS * ageS;
  return add(scale(out, push * age2 / 2), scale(across, -push * age2 * ageS / (3 * distanceM)));
}

const SPREAD_DIRS = waysRound(600);

export function comesOff({ seed, radiusM, starWatts, monoxideToWater: toWater = monoxideToWater(seed), dustToGas: perGas = dustToGas(seed) }: Pick<CometState, 'seed' | 'radiusM' | 'starWatts' | 'monoxideToWater' | 'dustToGas'>, distanceM: number) {
  const watts = irradianceWm2(starWatts, distanceM), share = openIce(seed), areaM2 = Math.PI * radiusM * radiusM * share;
  const { kg: waterKgM2S, kelvin: iceK } = iceGives(0.96 * watts), co = coFlow(0.96 * watts, toWater), gasKgM2S = waterKgM2S + co.kgM2S, gasKgS = gasKgM2S * areaM2;
  const composition = { h2o: gasKgM2S > 0 ? waterKgM2S / gasKgM2S : 0, co: gasKgM2S > 0 ? co.kgM2S / gasKgM2S : 0 };
  // source: mean speed of a gas let out into nothing, sqrt(8 k T / (pi m))
  const gasSpeedMs = (temperatureK: number, moleculeKg: number) => Math.sqrt(8 * boltzmannJK * temperatureK / (Math.PI * moleculeKg));
  const waterSpeedMs = composition.h2o * gasSpeedMs(iceK, waterIce.moleculeKg), coSpeedMs = composition.co * gasSpeedMs(co.temperatureK, carbonMonoxideIce.moleculeKg);
  return { toWater, watts, share, waterKgM2S, iceK, gasKgM2S, gasKgS, perGas, dustKgS: perGas * gasKgS, waterKgS: waterKgM2S * areaM2, carbonMonoxideKgS: co.kgM2S * areaM2, composition,
    gasMs: waterSpeedMs + coSpeedMs, gasLivesM: (waterSpeedMs * WATER_LIFETIME_1AU_S + coSpeedMs * CO_LIFETIME_1AU_S) * whole(distanceM / AU, 2) };
}

// source: Epstein 1924 and Whipple 1951: gas that goes out from a ball of radius R as 1/r^2 drags a grain on to v^2 = 3/4 C_D Z v_gas R / (rho a), Z its flow over the whole ball; C_D 2 for free molecules. OURS: no grain outruns the gas, and the two join by their sum
export function dustSpeedMs({ gasKgS, gasMs }: Pick<ReturnType<typeof comesOff>, 'gasKgS' | 'gasMs'>, radiusM: number, grainM: number, grainKgM3 = DUST_DENSITY): number {
  // source: Landau & Lifshitz, Fluid Mechanics 83, gas let out into nothing ends at sqrt(2 g / (g - 1) k T / m), with g 4/3 for water: this many times its mean speed of sqrt(8 k T / (pi m))
  const outMs = Math.sqrt(Math.PI) * gasMs, dragged = Math.sqrt(1.5 * gasKgS * outMs / (4 * Math.PI * radiusM * grainKgM3 * grainM));
  return dragged > 0 ? outMs / (1 + outMs / dragged) : 0;
}

export function cometActivity(state: CometState): CometActivity {
  const { address, seed, form, radiusM, dayS, way, fromStarM, bodyAxes: [x, y, z] } = state;
  const onBody = (v: Vector3): Vector3 => [dot(x, v), dot(y, v), dot(z, v)];
  const systemSun = scale(unit(fromStarM), -1), sun = onBody(systemSun);
  const distanceM = len(fromStarM), { toWater, watts, share, waterKgM2S, iceK, gasKgM2S, gasKgS, perGas, dustKgS, composition, gasMs, gasLivesM } = comesOff(state, distanceM);
  const tails = tailsOf(state, watts);
  const turn = way * 2 * Math.PI * radiusM / (Math.abs(dayS) * SPEED_MS);

  let given: ((d: Vector3, radii: number) => number) | undefined;
  const givenTo = () => {
    if (given) return given;
    const ice = patches({ seed, share }), lit = sunlit({ form, watts, monoxideToWater: toWater }, sun);
    const near = ice.near.map((x, k) => x * lit.near[k]!), far = ice.far.map((x, k) => x * lit.far[k]!);
    const mean = (map: Float64Array) => SPREAD_DIRS.reduce((sum, d) => sum + sampleEquirect(map, d), 0) / SPREAD_DIRS.length;
    const nearMean = mean(near), farMean = mean(far);
    return given = (d, radii) => {
      const wide = 1 - 1 / Math.max(radii, 1);
      return (1 - wide) * sampleEquirect(near, d) / nearMean + wide * sampleEquirect(far, d) / farMean;
    };
  };
  // source: Haser 1957, what is given goes straight out: rate / (4 pi v r^2), of which light breaks up a share on the way
  const densityAt = (offsetM: Vector3, kgS: number, speedMs: number, livesM: number) => {
    const r = len(offsetM);
    if (!(kgS > 0) || r < 0.05 * radiusM) return 0;
    const d = onBody(scale(offsetM, 1 / r)), groundM = radiusM * reach(form, d);
    if (r < groundM) return 0;
    const windsUp = turn * SPEED_MS / speedMs;
    const back = windsUp * (r / radiusM - 1), c = cos(back), s = sin(back);
    const left: Vector3 = [c * d[0] - s * d[1], s * d[0] + c * d[1], d[2]];
    return kgS / (4 * Math.PI * speedMs * r * r) * exp(-(r - groundM) / livesM) * givenTo()(left, r / radiusM);
  };

  return {
    address, distanceAu: distanceM / AU, wattsWm2: watts, iceK, openIceShare: share, waterKgM2S, gasKgS, dustKgS,
    composition, gasMs, dustMs: SPEED_MS, gasLivesM, opticalDepth: depthOver(perGas * gasKgM2S, radiusM), tails,
    gasDensityAt: offsetM => densityAt(offsetM, gasKgS, gasMs, gasLivesM),
    dustDensityAt: offsetM => {
      if (!(dustKgS > 0)) return 0;
      const sunward = dot(offsetM, systemSun), beside = dot(offsetM, offsetM) - sunward * sunward, turned = tails.standoffM;
      // source: Eddington 1910, grains thrown at one speed against an even push fill a paraboloid
      return sunward > turned - beside / (4 * turned) ? 0 : densityAt(offsetM, dustKgS, SPEED_MS, Infinity);
    },
    dustTailAt: (grainM, ageS) => dustTail(state, grainM, ageS),
  };
}
