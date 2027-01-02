import { len } from '../../../../core/math/vec';
import { frequencyWeight } from '../../../../core/physics/light/planck';
import type { Kelvin, NanomaggiesPerArcsec2 } from '../../../../core/units';
import type { ObsState } from '../../../../makers/cosmos/galaxy/obs';
import { SCENE_RD } from '../../../../core/physics/dynamics/units';
import { galaxyInput } from '../../../../makers/cosmos/galaxy/physics/galaxy-model';
import { discDustRatio } from '../../../../makers/cosmos/galaxy/physics/gas/dust-ratio';
import { KAPPA_D } from '../../../../makers/cosmos/galaxy/physics/gas/light/metallicity';
import { GalaxyPotential } from '../../../../makers/cosmos/galaxy/physics/potential';
import { unevenParams } from '../../../../makers/cosmos/galaxy/physics/gas/flow/uneven';
import { discWarp, evalDiscWarpZ } from '../../../../makers/cosmos/galaxy/subsystems/disc/warp';
import { spheroidFit } from '../../../../makers/cosmos/galaxy/physics/stellar/spheroid';
import { galaxyScale } from '../../../../makers/cosmos/galaxy/scene/units';
import { channelBands } from '../../../../makers/cosmos/galaxy/spectrum/spectra';
import type { ProceduralGalaxyParams } from '../../../../makers/cosmos/galaxy/types';
import { nmgyOfMagnitude } from '../../../../universe/units';
import { cameraEye, cameraFocalPx, cameraRotationMatrix, type CameraState } from '../flight/state';
import { displayLevels, meterWeights } from '../observe/tone';
import { SR_PER_ARCSEC2 } from '../../../simulate/light/lens/units';
import { CD_PER_NMGY_SR } from '../page-light';
import { readingOf, type MeterReading } from './histogram';
import type { Subject } from './subject';
import type { WorldSeen } from './world-seen';

// source: Willmer (2018), the Sun in r is 4.65 AB; one square parsec at ten parsecs is 21.572 magnitudes
const NMGY_PER_SUN_PC2 = nmgyOfMagnitude(4.65 + 21.572);
// source: looks.ts STARLIGHT, measured on accepted galaxies; the r band at 0.62 um
const STARS_K: Kelvin = 4400, R_UM = .62, GREEN_UM = .555;
// source: whole-galaxy.ts, the disc ends at 4.6 lengths of its scene
const END = 4.6;
const [COLUMNS, ROWS, STEPS] = [48, 32, 24];
// source: Rybicki and Lightman (1979) section 1.7, light that also scatters is lost as through the square root of the lost share; Draine (2003) albedo .6 in the visible
const SCATTERED_ON = Math.sqrt(1 - .6);
// source: ESTIMATE, the dust of a disc lies in a quarter of the height of its stars
const DUST_HEIGHT = .25, DUST_ROWS = 48;
// source: ESTIMATE, the brightest twentieth of a ground against the mean of its world, and the least a ground shows
const [BRIGHT_OVER_MEAN, LEAST_BRIGHT, MOST_BRIGHT] = [2.5, .3, .9];
// source: auto-exposure-hist.wgsl KEEPS_DETAIL and BODY_SHOWN
const [KEEPS_DETAIL, BODY_SHOWN] = [1.7, .42];

const starsAt = (um: number) => frequencyWeight(um, STARS_K) / frequencyWeight(R_UM, STARS_K);
function weightOnStars(obs: ObsState): number {
  const bands = channelBands(obs);
  return meterWeights(obs).reduce((sum, weight, c) => sum + weight * bands[c]!.reduce((light, [um, share]) => light + share * starsAt(um), 0), 0);
}

type Lift = (x: number, y: number, radius: number) => number;
function warpOf(p: ProceduralGalaxyParams, profiles: GalaxyPotential['profiles']): Lift {
  const warp = discWarp(p, profiles, galaxyScale(p));
  return (x, y, radius) => evalDiscWarpZ(warp, radius, Math.atan2(y, x));
}

type Along = (x: number, y: number, z: number, radius: number) => number;

function starsOf(p: ProceduralGalaxyParams, lift: Lift): Along {
  const h = Math.max(.01, p.thick), re = Math.max(.025, p.bulgeSize), flat = Math.max(.2, p.bulgeFlat), index = Math.min(8, Math.max(.7, p.sersicN || 1)), [bn, slope, norm, floor] = spheroidFit(index, END / (re * Math.max(1, flat)));
  const disc = (1 - p.bulge) / (4 * Math.PI * h * SCENE_RD ** 2), bulge = p.bulge / (flat * re ** 3);
  return (x, y, z, radius) => {
    const log = Math.log(Math.max(Math.hypot(x, y, z / flat) / re, 1e-6));
    return disc * Math.exp(-radius / SCENE_RD - Math.abs(z - lift(x, y, radius)) / h) + bulge * Math.max(0, norm * Math.exp(-bn * Math.exp(log / index) - slope * log) - floor);
  };
}

function dustOf(p: ProceduralGalaxyParams, profiles: GalaxyPotential['profiles'], lift: Lift): Along | undefined {
  if (!((p.dust ?? 1) > 0) || p.gasFraction === 0 || !profiles) return;
  const kpc = galaxyScale(p), height = Math.max(.01, p.thick) * DUST_HEIGHT;
  const depth = Array.from({ length: DUST_ROWS }, (_, i) => { const r = Math.max(.05, (i / (DUST_ROWS - 1)) * END * kpc); return KAPPA_D * discDustRatio(profiles, r, p.dust) * (profiles.sigmaHI(r) + profiles.sigmaH2(r)) * SCATTERED_ON; });
  return (x, y, z, radius) => {
    const at = radius / END * (DUST_ROWS - 1), i = Math.floor(at);
    return i >= DUST_ROWS - 1 ? 0 : (depth[i]! + (at - i) * (depth[i + 1]! - depth[i]!)) * Math.exp(-Math.abs(z - lift(x, y, radius)) / height) / (2 * height);
  };
}

function columnAlong(stars: Along, dust: Along | undefined, eye: readonly number[], way: readonly number[]): number {
  const middle = -(eye[0]! * way[0]! + eye[1]! * way[1]! + eye[2]! * way[2]!), apart2 = eye[0]! ** 2 + eye[1]! ** 2 + eye[2]! ** 2 - middle ** 2, half = Math.sqrt(Math.max(0, END ** 2 - apart2));
  const from = Math.max(0, middle - half), to = middle + half;
  if (!(to > from)) return 0;
  const crossing = way[2] ? -eye[2]! / way[2] : middle, centre = Math.min(to, Math.max(from, crossing)), side = STEPS / 2;
  let sum = 0, depth = 0;
  for (let i = 0; i < STEPS; i++) {
    const k = i < side ? side - 1 - i : i - side, end = i < side ? from : to, near = (k / side) ** 3, far = ((k + 1) / side) ** 3, at = centre + (end - centre) * (near + far) / 2, length = Math.abs(end - centre) * (far - near);
    const x = eye[0]! + at * way[0]!, y = eye[1]! + at * way[1]!, z = eye[2]! + at * way[2]!, radius = Math.hypot(x, y), through = dust ? dust(x, y, z, radius) * length : 0;
    sum += length * stars(x, y, z, radius) * Math.exp(-depth) * (through > 1e-6 ? -Math.expm1(-through) / through : 1);
    depth += through;
  }
  return sum;
}

const laws = new WeakMap<ProceduralGalaxyParams, readonly [Along, Along | undefined]>();
function lawsOf(p: ProceduralGalaxyParams): readonly [Along, Along | undefined] {
  const known = laws.get(p);
  if (known) return known;
  const shaped = (p.dust ?? 1) > 0 && p.gasFraction !== 0 || unevenParams(p).warpStrength;
  const { profiles } = shaped ? new GalaxyPotential(galaxyInput(p, true)) : { profiles: undefined }, lift = warpOf(p, profiles), made = [starsOf(p, lift), dustOf(p, profiles, lift)] as const;
  laws.set(p, made);
  return made;
}

export interface AwaitedRay { readonly xPx: number; readonly yPx: number; readonly column: number }

export function raysThrough(p: ProceduralGalaxyParams, camera: CameraState): readonly AwaitedRay[] {
  const [stars, dust] = lawsOf(p), eye = cameraEye(camera), r = cameraRotationMatrix(camera), focal = cameraFocalPx(camera), { width, height } = camera;
  return Array.from({ length: COLUMNS * ROWS }, (_, i) => {
    const xPx = (i % COLUMNS + .5) / COLUMNS * width, yPx = (Math.floor(i / COLUMNS) + .5) / ROWS * height, v = [(xPx - width / 2) / focal, (yPx - height / 2) / focal, -1], l = len([v[0]!, v[1]!, v[2]!]);
    return { xPx, yPx, column: columnAlong(stars, dust, eye, [0, 1, 2].map(k => (v[0]! * r[k]! + v[1]! * r[3 + k]! + v[2]! * r[6 + k]!) / l)) };
  });
}

export const nmgyPerColumn = (p: ProceduralGalaxyParams): number => p.intrinsicLum1e6LsunR > 0 ? p.intrinsicLum1e6LsunR * 1e6 / (1000 * galaxyScale(p)) ** 2 * NMGY_PER_SUN_PC2 : 0;

export function galaxyWhite(p: ProceduralGalaxyParams, camera: CameraState, obs: ObsState, [x, y, radius, weight]: Subject): NanomaggiesPerArcsec2 {
  const unit = nmgyPerColumn(p);
  if (!unit) return 0;
  const seen = raysThrough(p, camera).map(({ xPx, yPx, column }) => ({ column, share: Math.hypot(xPx - x, yPx - y) < radius ? weight : 1 })).sort((a, b) => b.column - a.column);
  const [, brightest, margin] = displayLevels(obs), above = (1 - brightest) * seen.reduce((sum, { share }) => sum + share, 0);
  let passed = 0;
  return seen.find(({ share }) => (passed += share) >= above)!.column * unit * weightOnStars(obs) * margin;
}

export function galaxyReading(p: ProceduralGalaxyParams, camera: CameraState): MeterReading | undefined {
  const unit = nmgyPerColumn(p) / SR_PER_ARCSEC2 * CD_PER_NMGY_SR * starsAt(GREEN_UM);
  return unit ? readingOf(raysThrough(p, camera).map(({ column }) => column * unit)) : undefined;
}

export function groundLevel({ meter: [card, , key, how], share, mean, sunUp }: WorldSeen): NanomaggiesPerArcsec2 {
  if (!(share > 0) || !(card > 0) || !(key > 0) || !(sunUp > 0)) return 0;
  const bright = Math.min(MOST_BRIGHT, Math.max(LEAST_BRIGHT, BRIGHT_OVER_MEAN * mean));
  return card * sunUp * (how & 8 ? Math.max(bright / KEEPS_DETAIL, bright / BRIGHT_OVER_MEAN / BODY_SHOWN) : bright) / key;
}
