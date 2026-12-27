import { birthGas } from '../birth-gas';
import { params as p } from '../data/params';
import type { GalaxyPotential } from '../potential';
import { MYR_PER_KPC_PER_KMS } from '../../../../core/math/dynamics-units';
import { randF32 } from '../../../../core/random/rng';
import { MILKY_WAY } from '../../catalogue/milky-way';
import { STREAM_PHOTO_DUST } from '../../../../universe/stream/names';
import { isAccepted } from '../../generator';
import * as accepted from '../../generator/gas/field';
import { armResponse } from './flow/arm-response';
import { barDensity, barFlow, orbitPoint, type BarFlow } from './flow/bar';
import { dustToGas, KAPPA_D, oh12 } from './light/metallicity';
import { leroyPressure } from './pressure';
import { atomicColumn, molecularColumn, type GasProfiles } from './profiles';
import { dispersionHI, solveVertical, verticalPair } from './flow/vertical';
import { complexesAt, discStructure, holesAt, holeSetting, LANE_SIGMA, laneWidth, logSigma, patchGain, STRUCTURE_RMS, SUN_COLUMN, structureAt, wanderWidth } from './flow/disc-structure';
import { featherSum, feathersAt, type Crossing } from './flow/feathers';
import { unevenScale } from './flow/uneven';
import { gamerNoise } from '../dust/gamer';
import {
  discPattern, evalYoungMidplaneZ, evalSpiralKinematics,
  evalFlocculentResponse, smoothstep01, spiralArmAngleAtR, type GalaxyStructureContext,
} from '../../subsystems/disc-pattern';

export type Phase = 'HI' | 'H2' | 'ep';
export interface GasField {
  readonly kpcPerUnit: number;
  sigma(phase: Phase, r: number, phi: number): number;
  rho(phase: Phase, x: number, y: number, z: number): number;
  dustRho(x: number, y: number, z: number): number;
  tauFaceOn(r: number, phi: number): number;
  annulusMass(phase: Phase, inner: number, outer: number): number;
  serialisable(): GasFieldTables;
}

export const bins = 64;
const turn = 2 * Math.PI;
const gaussian = (x: number) => Math.exp(-.5 * x * x);
function normalise(a: Float64Array) {
  const mean = a.reduce((s, v) => s + v) / a.length;
  if (!mean) return a.fill(1);
  for (let i = 0; i < a.length; i++) a[i]! /= mean;
}

export const barSense = (ctx: GalaxyStructureContext) => ctx.winding < 0 ? 1 : -1;
function barWeight(ctx: GalaxyStructureContext, flow: BarFlow | null, r: number, phi: number) {
  const length = Math.max(ctx.params.barLen, p.barMinimum);
  if (!flow || ctx.wBar === 0 || r >= length) return 1;
  const d = barDensity(flow, r * flow.length / length, barSense(ctx) * (phi - ctx.barAngleRad));
  return 1 + ctx.wBar * (d - 1) * (1 - smoothstep01(.88, 1, r / length));
}

function fft(re: Float64Array, im: Float64Array, inverse: boolean) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j]!, re[i]!]; [im[i], im[j]] = [im[j]!, im[i]!]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (inverse ? 2 : -2) * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let j = 0; j < len / 2; j++) {
        const u = i + j, v = u + len / 2;
        const xr = re[v]! * cr - im[v]! * ci, xi = re[v]! * ci + im[v]! * cr;
        re[v] = re[u]! - xr; im[v] = im[u]! - xi;
        re[u]! += xr; im[u]! += xi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}
function circularConvolve(a: Float64Array, kernel: Float64Array) {
  const n = a.length, ar = Float64Array.from(a), ai = new Float64Array(n), kr = Float64Array.from(kernel), ki = new Float64Array(n);
  fft(ar, ai, false);
  fft(kr, ki, false);
  for (let i = 0; i < n; i++) {
    const r = ar[i]! * kr[i]! - ai[i]! * ki[i]!;
    ai[i] = ar[i]! * ki[i]! + ai[i]! * kr[i]!;
    ar[i] = r;
  }
  fft(ar, ai, true);
  for (let i = 0; i < n; i++) a[i] = ar[i]! / n;
}

// Cold neutral medium share of the atomic gas. Two-phase equilibrium
// gives more CNM at higher pressure (Wolfire+2003): 40% at the solar
// circle (Heiles & Troland 2003).
// Dickey et al. 2009 (arXiv:0901.2379) find 15–20% cold HI from
// the solar circle to 25 kpc. Retain pressure contrasts across arms,
// blending from the local calibration over one radial kpc.
export function coldNormalisation(g: GasProfiles, r: number, meanPressure: number, capture: number) {
  if (!g.ring || r <= MILKY_WAY.r0Kpc || !(meanPressure > 0)) return p.cnmSolar;
  const ambient = (.175 - capture) / (1 - capture);
  const outer = ambient * (p.cnmPressure / meanPressure) ** p.cnmIndex;
  return p.cnmSolar + (outer - p.cnmSolar) * smoothstep01(0, 1, r - MILKY_WAY.r0Kpc);
}

export const coldFraction = (pressure: number, normalisation = p.cnmSolar) =>
  Math.min(p.cnmMax, normalisation * (Math.max(0, pressure) / p.cnmPressure) ** p.cnmIndex);
export const carrier = (cold: number) => cold + p.warmDust * (1 - cold);

// source: Nieten+2006 (astro-ph/0512563)
export const ARM_SHARE = .7;
/**
 * Dust lanes of a bar. Their course is the flow's crowding ridge (bar-flow.ts)
 * from the bar's end inwards, offset to the leading side; where that ridge
 * leaves the lane for its own inner ring, the lane curves on through a quarter
 * turn into the nuclear ring. The flow's linear orbits cannot shock, so the
 * lane's share of the cold gas and its width are set: half the ring's gas, in
 * 70 pc (1 sigma), fading where the bar's end joins the arms. Assumed; gas simulations of bars put a thin shock there
 * and empty the rest of the bar (Athanassoula 1992 MNRAS 259 345).
 */
const BAR_LANE = { share: .5, width: .07 } as const;
interface Lane { r: number[]; theta: number[] }
const lanesOf = new WeakMap<BarFlow, Lane>();
function barCourse(flow: BarFlow, nuclear: number): Lane {
  let lane = lanesOf.get(flow);
  if (lane) return lane;
  const ridge = flow.ridge;
  let first = ridge.length - 1;
  while (first > 0 && Math.abs(ridge[first - 1]!.theta - ridge[first]!.theta) < .12) first--;
  const r: number[] = [], theta: number[] = [];
  const mean = (k: number) => {
    let sum = 0, n = 0;
    for (let j = Math.max(first, k - 3); j <= Math.min(ridge.length - 1, k + 3); j++) { sum += ridge[j]!.theta; n++; }
    return sum / n;
  };
  const start = ridge[first]!.r, from = mean(first);
  for (let k = 0; k < 24 && nuclear < start; k++) {
    const u = k / 24;
    r.push(nuclear * (start / nuclear) ** u);
    theta.push(from + (1 - u) ** 1.5 * Math.PI / 2);
  }
  for (let k = first; k < ridge.length; k++) { r.push(ridge[k]!.r); theta.push(mean(k)); }
  lanesOf.set(flow, lane = { r, theta });
  return lane;
}
/** One lane's crossing of a ring: azimuth, share of the ring's cold gas, 1 sigma width (kpc across the ring). */
interface BarCrossing { centre: number; front: number; width: number }
// source: ESTIMATE, feather spacing near centre (kpc)
const BAR_PATCH = .8;
// source: ESTIMATE
const BAR_LANE_SIGMA = .7, BAR_WIDTH_SIGMA = .45;
export function barFront(ctx: GalaxyStructureContext, flow: BarFlow | null, sceneR: number, ringed = false): [BarCrossing, BarCrossing] {
  const none = { front: 0, centre: 0, width: 1 }, length = Math.max(ctx.params.barLen, p.barMinimum);
  if (!flow || !ctx.wBar || flow.ridge.length < 2 || sceneR >= 1.1 * length) return [none, none];
  // The Milky Way's nuclear ring is measured, about 150 pc (Molinari+2011 arXiv:1105.5486: 100 pc);
  // others get the x2 ring of the scene.
  const scale = flow.length / length, at = sceneR * scale;
  const { r, theta } = barCourse(flow, ringed ? .15 : (ctx.rings?.x2 ?? .17 * length) * scale);
  if (at <= r[0]! || at >= r[r.length - 1]!) return [none, none];
  let k = 1;
  while (r[k]! < at) k++;
  const f = (at - r[k - 1]!) / (r[k]! - r[k - 1]!), angle = theta[k - 1]! + f * (theta[k]! - theta[k - 1]!);
  const slope = (theta[k]! - theta[k - 1]!) / (r[k]! - r[k - 1]!);
  const { offset } = discStructure(ctx), u = at / flow.length;
  // source: ESTIMATE, cloud/galaxy-real
  const back = .6 * Math.min(1, unevenScale(ctx.params)) * smoothstep01(.7, 1.1, u) ** 1.5;
  return [0, 1].map(side => {
    const rough = (lane: number) => (gamerNoise(at / BAR_PATCH + offset[0], 9.5 * side + 3.5, lane + .5) + .5 * gamerNoise(2 * at / BAR_PATCH + offset[1], 9.5 * side + 3.5, lane + 1.5)) / (STRUCTURE_RMS * Math.sqrt(1.25));
    const thick = BAR_LANE.width * (.7 + .9 * u) * patchGain(BAR_WIDTH_SIGMA, rough(100), 1);
    const wander = .5 * BAR_LANE.width * rough(110) / at;
    return { centre: ctx.barAngleRad + side * Math.PI + barSense(ctx) * (angle + wander - back), width: Math.min(.5 * at, thick * Math.hypot(1, at * slope)),
      front: .5 * BAR_LANE.share * ctx.wBar * Math.min(1.8, patchGain(BAR_LANE_SIGMA, rough(120), 1)) * smoothstep01(r[0]!, 1.5 * r[0]!, at) * (1 - smoothstep01(.5, 1.05, u)) };
  }) as [BarCrossing, BarCrossing];
}

/**
 * Short feathers on the side the gas of a bar lane comes from: gas on its way
 * in from the bar's end collects before it meets the shock, seen as dust spurs
 * at a large angle to the lane (Sheth+2000 ApJ 532, 221). Listed like the
 * arms' feathers, one ring at a time. Spacing, length (0.25 to 0.9 kpc),
 * angle and contrast are assumed.
 */
export function barFeathers(ctx: GalaxyStructureContext, flow: BarFlow | null, sceneR: number, r: number, cell: number, ringed = false): Crossing[] {
  const out: Crossing[] = [], length = Math.max(ctx.params.barLen, p.barMinimum);
  if (!flow || !ctx.wBar || sceneR >= 1.1 * length || r < .15 * length) return out;
  const k = r / sceneR, L = length * k, seed = ctx.params.seed >>> 0;
  for (const side of [0, 1]) {
    let root = .2 * L;
    for (let i = 0; i < 40 && root < .95 * L; i++) {
      const u = (lane: number) => randF32(seed, STREAM_PHOTO_DUST, 5000 + 40 * side + i, lane);
      const reach = .25 + .65 * u(67), lean = .35 + .5 * u(68), gain = 1.5 + 3.5 * u(69);
      const s = (r - root) / lean;
      root += (.25 + .5 * u(70)) * Math.max(.5, Math.min(1, L / 4));
      if (s < 0 || s > reach) continue;
      const lane = barFront(ctx, flow, sceneR, ringed)[side]!;
      if (!lane.front) continue;
      const sigma = Math.hypot(.045, .5 * cell), slope = Math.sqrt(1 - lean * lean) / (lean * r);
      out.push({ phi: lane.centre - barSense(ctx) * s * Math.sqrt(1 - lean * lean) / r, gain: ctx.wBar * gain * smoothstep01(1, 3.5, s * Math.sqrt(1 - lean * lean) / lane.width) * (1 - smoothstep01(.4, 1, s / reach)) * .045 / sigma,
        width: sigma * Math.hypot(1, r * slope) / r, slope: -barSense(ctx) * slope, site: -1 - i });
    }
  }
  return out;
}

function barLane(ctx: GalaxyStructureContext, flow: BarFlow | null, sceneR: number, r: number, n: number, offset: number, ringed: boolean, patchy: Float64Array) {
  const lanes = new Float64Array(n), pair = barFront(ctx, flow, sceneR, ringed), front = pair[0].front + pair[1].front;
  if (!front) return { front, lanes };
  for (let i = 0; i < n; i++) {
    const phi = turn * (i + .5) / n + offset;
    for (const c of pair) {
      const d = phi - c.centre;
      lanes[i]! += patchy[i]! * c.front / c.width * gaussian(r * (d - turn * Math.round(d / turn)) / c.width);
    }
  }
  normalise(lanes);
  return { front, lanes };
}

/** kpc normal to an arm per radian of azimuth. */
const leverArm = (ctx: GalaxyStructureContext, r: number) => Math.max(.35, r * ctx.tanPitch / Math.hypot(1, ctx.tanPitch));

export function ringParameters(ctx: GalaxyStructureContext, m: GalaxyPotential, g: GasProfiles, r: number, n: number, flow: BarFlow | null) {
  const sceneR = r / m.kpcPerUnit, arms = Math.max(1, ctx.armsEff);
  const sin = ctx.tanPitch / Math.hypot(1, ctx.tanPitch);
  const omega = m.sample('omega', r), pattern = m.sample('omega', ctx.rCorotation * m.kpcPerUnit);
  const mach = r * (omega - pattern) * sin / p.cEff;
  const limit = p.qsUnbarredMax + ctx.wBar * (p.qsBase + p.qsSlope - p.qsUnbarredMax);
  const qs = Math.min(limit, p.qsBase + p.qsSlope * ctx.params.armStrength);
  const response = armResponse(mach, qs, m.sample('gamma', r), sin, turn * r * omega * sin / (arms * p.cEff), arms);
  const phase = evalSpiralKinematics(ctx, sceneR).dustPhaseRad;
  const drift = -ctx.winding * (omega - pattern) * p.lifetime / MYR_PER_KPC_PER_KMS;
  const activity = ctx.armsEff ? Math.max(0, Math.min(1, ctx.params.armStrength)) * (1 - ctx.wFlocc) : 0;
  const ring = Math.max(.1, ctx.params.ringR);
  const oval = .12 * ctx.wBar;
  const barGate = 1 - ctx.wBar * (1 - smoothstep01(ctx.params.barLen, ctx.params.barLen + p.barTransition, sceneR));
  const local = { ...ctx, flocWavelets: ctx.flocWavelets.filter(w => Math.abs(sceneR - w.r0) <= 3.8 * w.sigR) };
  const centres = ctx.arms.map((_, k) => spiralArmAngleAtR(ctx, k, sceneR, phase));
  const compression = mach * mach / (1 + mach * mach);
  // MW two-phase arm cycle (Kim, Kim & Ostriker 2008, arXiv:0804.0139
  // §6, SU2). In steady flow 14% residence time puts 14% of the
  // atomic mass in the cold front, occupying 1% of the arm spacing.
  const capture = g.ring ? .14 * smoothstep01(0, .05, activity * barGate * qs)
    * smoothstep01(1, 2, Math.abs(mach) * p.cEff / .8) : 0;
  const structure = discStructure(ctx), lane = laneWidth(r), wander = barGate * wanderWidth(r) / leverArm(ctx, r), cell = turn * r / n;
  const direction = -ctx.winding * Math.sign(mach) * arms * bins / turn;
  const holes = holeSetting(g.sigmaH2(r) * 1e9 / g.masses.depletion, dispersionHI(r / g.r25) / m.sample('nuZ', r));
  const feathers = [...feathersAt(ctx, m, r, activity * barGate, cell), ...barFeathers(ctx, flow, sceneR, r, cell, !!g.ring)];
  return { holes, feathers, sceneR, arms, sin, response, phase, drift, activity, ring, oval, barGate, local, centres, compression, capture, direction, structure, lane, wander, cell };
}

export const barCalm = (ctx: GalaxyStructureContext, sceneR: number) =>
  1 - .75 * ctx.wBar * (1 - smoothstep01(.4, .85, sceneR / Math.max(ctx.params.barLen, p.barMinimum)));

export function ringWeights(ctx: GalaxyStructureContext, m: GalaxyPotential, g: GasProfiles, r: number, flow: BarFlow | null, n = bins, offset = 0) {
  const { sceneR, arms, sin, response, drift, activity, ring, oval, barGate, local, centres, compression, capture, direction, structure, lane: width, wander, cell, holes, feathers } =
    ringParameters(ctx, m, g, r, n, flow);
  const W = new Float64Array(n), HI = new Float64Array(n), H2 = new Float64Array(n), lanes = new Float64Array(n), fragments = new Float64Array(n);
  const patch = new Float64Array(n), gates = new Float64Array(n), near = new Float64Array(n), hole = new Float64Array(n), patchy = new Float64Array(n);
  const calm = barCalm(ctx, sceneR);
  for (let i = 0; i < n; i++) {
    const phi = turn * (i + .5) / n + offset, { shift, log, gate } = structureAt(structure, r, phi, cell);
    const wandered = phi - wander * shift;
    patch[i] = calm * log;
    gates[i] = calm * gate;
    near[i] = gate;
    let shock = 0, norm = 0, lane = 0, born = 0;
    for (const centre of centres) {
      const d = wandered - centre;
      const offset = d - turn * Math.round(d / turn);
      const u = (offset * direction % bins + bins) % bins;
      const j = Math.floor(u), a = response.profile[j]!;
      const w = gaussian(offset * arms / 1.35);
      norm += w;
      shock += w * (a + (u - j) * (response.profile[(j + 1) % bins]! - a));
      lane += gaussian(r * sin * offset / width);
      const aged = d - .5 * drift;
      born += gaussian(r * sin * (aged - turn * Math.round(aged / turn)) / (2.5 * width));
    }
    shock /= norm || 1;
    const fl = ctx.wFlocc || activity ? evalFlocculentResponse(local, sceneR, phi).fleece : 0;
    hole[i] = holesAt(structure, holes, r, phi, cell, 1 + activity * barGate * (1.5 * born - .5), gate * calm) * complexesAt(structure, r, phi, cell, gate * calm) * (1 + featherSum(feathers, wandered) * patchGain(LANE_SIGMA, log, gate));
    patchy[i] = patchGain(LANE_SIGMA, log, gate);
    lanes[i] = lane * compression * patchy[i]!;
    fragments[i] = 1 + 3 * Math.max(0, Math.min(1, ctx.params.flocc)) * fl ** 2;
    const fragmentsGain = 1 + p.floccWeight * ctx.wFlocc * fl;
    const nuclear = 1 + smoothstep01(p.nuclearInner, 2 * p.nuclearInner, sceneR) *
      (1 - smoothstep01(.8 * p.nuclearOuter, p.nuclearOuter, sceneR)) *
      gaussian(Math.sin(Math.max(p.nuclearArms, arms) * (phi - ctx.barAngleRad -
        ctx.winding * Math.log(sceneR / p.nuclearInner) / p.nuclearTangent) / 2) / p.nuclearWidth);
    const ringRadius = sceneR * (1 - oval * Math.cos(2 * (phi - ctx.barAngleRad)));
    const crowding = 1 + 2 * Math.max(0, ctx.params.ring) *
      gaussian((ringRadius - ring) / (.08 * ring));
    const excess = shock - 1;
    W[i] = (1 + activity * barGate * excess) * fragmentsGain * nuclear * crowding * barWeight(ctx, flow, sceneR, phi);
  }
  normalise(W);
  const hi = g.sigmaHI(r), h2 = g.sigmaH2(r), stars = m.stars.surfaceDensity(r) / 1e6;
  const meanP = leroyPressure(hi + h2, stars, g.rd);
  const cold = new Float64Array(n);
  const cnm = coldNormalisation(g, r, meanP, capture);
  for (let i = 0; i < n; i++) {
    const w = W[i]!;
    const pressure = leroyPressure((hi + h2) * w, stars, g.rd);
    cold[i] = coldFraction(pressure, cnm);
    const q = (pressure / meanP) ** p.pressureIndex;
    const total = hi + h2 * q;
    H2[i] = total ? w * h2 * q / total : w;
    HI[i] = total ? w * hi / total : w;
  }
  const sigma = p.cEff * p.lifetime / MYR_PER_KPC_PER_KMS * n / (turn * r * sin);
  const reach = Math.min(n / 2, Math.ceil(4 * sigma));
  if (n > bins) {
    const kernel = new Float64Array(n);
    kernel[0] = 1;
    for (let j = 1; j <= reach; ++j) {
      const w = gaussian(j / sigma) * (j === n / 2 ? .5 : 1);
      kernel[j]! += w;
      kernel[(n - j) % n]! += w;
    }
    circularConvolve(H2, kernel);
    circularConvolve(HI, kernel);
  } else {
    const raw = H2.slice(), rawHI = HI.slice();
    for (let j = 1; j <= reach; ++j) {
      const w = gaussian(j / sigma) * (j === n / 2 ? .5 : 1);
      for (let i = 0; i < n; ++i) {
        H2[i]! += w * (raw[(i + j) % n]! + raw[(i + n - j) % n]!);
        HI[i]! += w * (rawHI[(i + j) % n]! + rawHI[(i + n - j) % n]!);
      }
    }
  }
  normalise(H2);
  normalise(HI);
  normalise(fragments);
  const mixed = .6 * activity * barGate;
  const front = ARM_SHARE * mixed * Math.min(1, 1.4 * Math.max(...lanes)) * smoothstep01(.25, 1, r / g.rd);
  normalise(lanes);
  for (let i = 0; i < n; i++) {
    H2[i] = (1 - mixed) * H2[i]! + (mixed - front) * fragments[i]! + front * lanes[i]!;
    // The shock compresses the cold atomic phase with the molecular gas;
    // the warm phase, transonic at 7 km/s, barely responds (two-phase
    // spiral shocks: Dobbs & Bonnell 2007 MNRAS 376 1747). The cold share
    // itself rises with the shock pressure (coldFraction).
    HI[i] = fragments[i]! * (cold[i]! * HI[i]! + 1 - cold[i]!);
  }
  normalise(HI);
  const bar = n > bins ? barLane(ctx, flow, sceneR, r, n, offset, !!g.ring, patchy) : { front: 0, lanes: W };
  if (bar.front > 0) {
    for (let i = 0; i < n; i++) {
      H2[i] = (1 - bar.front) * H2[i]! + bar.front * bar.lanes[i]!;
      HI[i] = (1 - bar.front * cold[i]!) * HI[i]! + bar.front * cold[i]! * bar.lanes[i]!;
    }
    normalise(HI);
  }
  if (capture) {
    for (let i = 0; i < n; i++) {
      const ambient = HI[i]! * (1 - capture), shocked = capture * lanes[i]!;
      HI[i] = ambient + shocked;
      cold[i] = (ambient * cold[i]! + shocked) / HI[i]!;
    }
  }
  const spread = logSigma(ctx);
  for (let i = 0; i < n; i++) {
    HI[i] = SUN_COLUMN[0] + near[i]! * (HI[i]! * hole[i]! * patchGain(spread.HI, patch[i]!, gates[i]!) - SUN_COLUMN[0]);
    H2[i] = SUN_COLUMN[1] + near[i]! * (H2[i]! * hole[i]! * patchGain(spread.H2, patch[i]!, gates[i]!) - SUN_COLUMN[1]);
  }
  normalise(HI);
  normalise(H2);
  shield(HI, H2, hi, h2);
  return { HI, H2, W, cold, clumped: cloudShare(H2) };
}

const molecular = (x: number) => { const q = x > 0 ? x ** SHIELD_INDEX : 0; return q / (1 + q); };
/**
 * H2 / HI grows as (column / shielding column)^1.3: simulations that follow
 * the H2 chemistry (Gnedin & Draine 2014 arXiv:1406.4129, eq. 9:
 * 1 + 0.7 s^0.5 / (1 + s), s = (0.001 + 0.1 U)^0.7, which is 1.26 at the
 * Sun's ultraviolet field and 1.35 at ten times it). Fitted at 0.5 kpc
 * and coarser; its use on 0.1 kpc cells is an assumption.
 */
export const SHIELD_INDEX = 1.3;
const SHIELD_STEPS = 8;
function equalColumn(total: Float64Array, ratio: number) {
  let log = Math.log(total.reduce((a, x) => a + x, 0) / total.length) - Math.log(ratio) / SHIELD_INDEX;
  for (let k = 0; k < SHIELD_STEPS; k++) {
    const scale = Math.exp(-log);
    let dense = 0, rest = 0, slope = 0;
    for (const x of total) { const f = molecular(x * scale); dense += x * f; rest += x * (1 - f); slope += x * f * (1 - f); }
    if (!(dense > 0 && rest > 0)) break;
    log += (Math.log(dense / rest) - Math.log(ratio)) / (SHIELD_INDEX * slope * (1 / dense + 1 / rest));
  }
  return Math.exp(log);
}
export function shield(HI: Float64Array, H2: Float64Array, hi: number, h2: number) {
  if (!(hi > 0 && h2 > 0)) return 0;
  const total = HI.map((x, i) => hi * x + h2 * H2[i]!), column = equalColumn(total, h2 / hi);
  for (const [i, x] of total.entries()) {
    const f = molecular(x / column);
    H2[i] = x * f / h2;
    HI[i] = x * (1 - f) / hi;
  }
  normalise(HI);
  normalise(H2);
  return column;
}
export function cloudShare(H2: Float64Array) {
  const column = equalColumn(H2, (1 - p.diffuseH2) / p.diffuseH2), out = H2.map((x) => x * molecular(x / column));
  normalise(out);
  return out;
}

export function armPatterns(ctx: GalaxyStructureContext) {
  const arms = Math.max(0, Math.min(ctx.params.arms, ctx.params.unrestricted ? Infinity : 8));
  if (Number.isInteger(arms)) return [{ ctx, weight: 1 }];
  const f = smoothstep01(0, 1, arms % 1);
  return [Math.floor(arms), Math.ceil(arms)].map((n, i) => ({
    ctx: discPattern({ ...ctx.params, arms: n }, true, true).ctx,
    weight: i ? f : 1 - f,
  }));
}

function front(c: GalaxyStructureContext, k: number, r: number, phaseShift: number) {
  const centre = spiralArmAngleAtR(c, k, r / c.units.kpcPerUnit, phaseShift);
  const s = discStructure(c), width = wanderWidth(r) / leverArm(c, r);
  const first = centre + width * structureAt(s, r, centre, 0).shift;
  return centre + width * structureAt(s, r, first, 0).shift;
}

function laneGeometry(c: GalaxyStructureContext, field: AnalyticDiscGas) {
  const pitch = Math.atan(c.tanPitch);
  const length = Math.max(.25, c.params.barLen);
  const bar: { r: number; phi: number; slope: number; width: number; depth: number }[] = [];
  const flow = field.tables.bar, sense = barSense(c), toScene = flow ? length / flow.length : 0;
  for (const q of c.wBar && flow ? flow.ridge : []) {
    bar.push({ r: q.r * toScene, phi: c.barAngleRad + sense * q.theta, slope: 0, width: q.width * toScene, depth: q.depth });
  }
  for (const [i, point] of bar.entries()) {
    const l = bar[Math.max(0, i - 1)]!, h = bar[Math.min(bar.length - 1, i + 1)]!;
    point.slope = (h.phi - l.phi) / (h.r - l.r || 1);
  }
  const barSpurs: { r: number[]; phi: number[] }[] = [];
  if (flow && bar.length > 2) {
    let at = bar[0]!.r + .05 * length, n = 0;
    while (at < .92 * length) {
      const k = flow.ridge.findIndex(q => q.r * toScene >= at);
      if (k < 0) break;
      const q = flow.ridge[k]!;
      let best = flow.orbits[0]!, err = Infinity;
      for (const o of flow.orbits) {
        const e = Math.abs(orbitPoint(o, q.theta).r - q.r);
        if (e < err) { err = e; best = o; }
      }
      const reach = (p.barSpurMin + p.barSpurSpan * randF32(c.params.seed, STREAM_PHOTO_DUST, n, 58)) * flow.length;
      const r: number[] = [], phi: number[] = [];
      let travelled = 0, last = orbitPoint(best, q.theta), sign = 0;
      for (let j = 1; j <= 96 && travelled < reach; j++) {
        const next = orbitPoint(best, q.theta + j * Math.PI / 192);
        const dr = next.r - last.r;
        if (sign && Math.sign(dr) !== sign) break;
        sign = Math.sign(dr) || sign;
        travelled += Math.hypot(dr, .5 * (next.r + last.r) * (next.theta - last.theta));
        r.push(last.r * toScene);
        phi.push(c.barAngleRad + sense * last.theta);
        last = next;
      }
      if (r.length > 3) {
        if (r[0]! > r[r.length - 1]!) { r.reverse(); phi.reverse(); }
        barSpurs.push({ r, phi });
      }
      at += (p.barSpurGap + p.barSpurGap * 1.5 * randF32(c.params.seed, STREAM_PHOTO_DUST, n++, 59)) * length;
    }
  }
  const patternSpeed = field.model.sample('omega', c.rCorotation * field.kpcPerUnit);
  return { frame: c, length, bar, barSpurs, pitch, sin: Math.sin(pitch), patternSpeed };
}

const geometry = new WeakMap<AnalyticDiscGas, ReturnType<typeof laneGeometryWithWeights>>();
function laneGeometryWithWeights(field: AnalyticDiscGas) {
  return armPatterns(field.frame).map(({ ctx, weight }) => ({ ...laneGeometry(ctx, field), weight }));
}

// source: Reid+2014 (BeSSeL parallaxes, Sagittarius arm)
const ARM_GATHER = 0.6;
export function shockSite(field: AnalyticDiscGas, r: number, phi: number, feather: boolean, upstreamMyr = 0, stream = 0) {
  if (isAccepted(field.frame.params)) return accepted.shockSite(field, r, phi, feather, upstreamMyr, stream);
  let patterns = geometry.get(field);
  if (!patterns) geometry.set(field, patterns = laneGeometryWithWeights(field));
  const radius = r / field.kpcPerUnit;
  let delta = 0, ridge = 0, bend = 0;
  const offset = (angle: number) => {
    const t = angle - phi;
    return t - turn * Math.round(t / turn);
  };
  for (const { frame: c, weight, length, bar, barSpurs, pitch, sin, patternSpeed } of patterns) {
    const u = radius / length;
    const barred = c.wBar * (1 - smoothstep01(.96, 1.08, u));
    const kin = evalSpiralKinematics(c, radius);
    const activity = weight * (1 - barred) * (.94 + .06 * kin.shockGate) *
      smoothstep01(0, .78, c.params.armStrength) * (1 - .9 * c.wFlocc);
    const base = -c.winding * pitch;
    function attract(d: number, reach: number, strength: number, tangent: number, gather = 1) {
      if (Math.abs(d) >= reach) return;
      const w = strength * (1 - smoothstep01(.68, 1, Math.abs(d) / reach));
      delta += w * gather * d;
      ridge += w;
      bend += w * (tangent - base);
    }
    if (barred && bar.length > 1 && radius > bar[0]!.r) {
      let j = 1;
      while (j < bar.length - 1 && bar[j]!.r < radius) j++;
      const a = bar[j - 1]!, b = bar[j]!;
      const slope = (b.phi - a.phi) / (b.r - a.r);
      const angle = a.phi + (radius - a.r) * slope;
      const u = (radius - a.r) / (b.r - a.r);
      const gradient = a.slope * (1 - u) + b.slope * u;
      const tangent = -c.winding * Math.atan2(1, c.winding * radius * gradient);
      const depth = a.depth * (1 - u) + b.depth * u, width = a.width * (1 - u) + b.width * u;
      const collect = smoothstep01(1.2, 3, depth);
      const strength = weight * barred * collect * smoothstep01(bar[0]!.r, bar[0]!.r + .1 * length, radius);
      const reach = Math.min(1.5, p.barCapture * width / radius);
      if (feather && barSpurs.length) {
        for (const sp of barSpurs) {
          const n = sp.r.length;
          if (!(radius > sp.r[0]! && radius < sp.r[n - 1]!)) continue;
          let k = 1;
          while (k < n - 1 && sp.r[k]! < radius) k++;
          const f = (radius - sp.r[k - 1]!) / (sp.r[k]! - sp.r[k - 1]! || 1);
          const at = sp.phi[k - 1]! + f * (sp.phi[k]! - sp.phi[k - 1]!);
          const s = (k - 1 + f) / (n - 1);
          const g = (sp.phi[k]! - sp.phi[k - 1]!) / (sp.r[k]! - sp.r[k - 1]! || 1);
          const fade = weight * barred * (1 - smoothstep01(.6, 1, s));
          attract(offset(at), reach, .95 * fade, -c.winding * Math.atan2(1, c.winding * radius * g));
          attract(offset(at + Math.PI), reach, .95 * fade, -c.winding * Math.atan2(1, c.winding * radius * g));
        }
      }
      attract(offset(angle), reach, .98 * strength, tangent);
      attract(offset(angle + Math.PI), reach, .98 * strength, tangent);
    }
    if (!activity || !c.armsEff) continue;
    if (feather && c.armsEff) {
      const reach = Math.min(1.1, 1.2 / r), bow = wanderWidth(r) / leverArm(c, r) * structureAt(discStructure(c), r, phi, 0).shift;
      for (const f of feathersAt(c, field.model, r, 1)) {
        if (f.site % 2 !== stream) continue;
        const relative = -c.winding * Math.atan2(1, c.winding * r * f.slope);
        attract(offset(f.phi + bow), reach, activity * smoothstep01(0, .6, f.gain), relative);
      }
    } else {
      const reach = Math.min(Math.PI, 3.8 / c.armsEff, 1.22 / (sin * r));
      const next = evalSpiralKinematics(c, (r + .02) / field.kpcPerUnit);
      const lead = upstreamMyr ? c.winding * (field.model.sample('omega', r) - patternSpeed) *
        upstreamMyr / MYR_PER_KPC_PER_KMS * (1 - barred) : 0;
      for (let k = 0; k < c.armsEff; k++) {
        const angle = front(c, k, r, kin.dustPhaseRad + lead);
        const d = offset(angle);
        if (Math.abs(d) >= reach) continue;
        const slope = (front(c, k, r + .02, next.dustPhaseRad + lead) - angle) / .02;
        attract(d, reach, .99 * activity, -c.winding * Math.atan2(1, c.winding * r * slope), ARM_GATHER);
      }
    }
  }
  const norm = Math.max(1, ridge);
  return { phi: phi + delta / norm, ridge: ridge / norm, bend: bend / norm };
}

function mixedPattern(patterns: ReturnType<typeof armPatterns>, model: GalaxyPotential, g: GasProfiles, r: number,
  flow: BarFlow | null) {
  const first = patterns[0]!;
  const base = ringWeights(first.ctx, model, g, r, flow);
  if (patterns[1]) {
    const second = patterns[1];
    const other = ringWeights(second.ctx, model, g, r, flow);
    for (const k of ['HI', 'H2', 'W', 'cold'] as const) for (let i = 0; i < bins; i++)
      base[k][i] = first.weight * base[k][i]! + second.weight * other[k][i]!;
  }
  const { HI, H2, W, cold } = base;
  function cumulative(a: Float64Array) {
    let sum = 0;
    const values = a.map(x => sum += x);
    const shift = values.reduce((s, x, i) => s + x - i - 1, 0) / bins;
    return { values, shift };
  }
  const carrying = cold.map(carrier);
  const coldMean = HI.reduce((sum, x, j) => sum + x * carrying[j]!, 0) / bins;
  return { HI, H2, W, cold, carrying, coldMean, peak: Math.max(...W), atomicCDF: cumulative(HI), molecularCDF: cumulative(H2) };
}

function discDustRatioBudget(g: GasProfiles, r: number, dust: number) {
  const x = oh12(g, r);
  const prior = dustToGas(x, dust, birthGas(g, r)?.elements);
  // source: Draine+2007; Pilyugin & Thuan; Remy-Ruyer+2014
  const neutral = p.dgDraine * Math.min(p.dgLimit, Math.max(0, dust / p.dustRef)) * 10 ** (x - p.neutralOH);
  // Molecular gas is at least as depleted into grains as atomic gas
  // (Jenkins 2009 arXiv:0905.3173), so the enriched neutral law holds
  // whatever the molecular share. (Gating it by the atomic fraction gave a
  // molecular inner disc the lower H II-region law: D/G rose outwards.)
  const mix = smoothstep01(7.95, 8.13, x) * (1 - smoothstep01(.82, 1.20, r / g.r25));
  return prior + mix * (neutral - prior);
}

export function discDustRatio(g: GasProfiles, r: number, dust: number) {
  const available = discDustRatioBudget(g, r, dust);
  const sun = MILKY_WAY.r0Kpc;
  if (!g.ring || r <= sun) return available;
  // Zhang et al. 2026 §4.3, Fig. 7b (arXiv:2601.02724) measure a
  // 6.6 ± 0.3 kpc scale length in vertically integrated reddening out
  // to R=14 kpc. The outer HI maximum is not a second dust ring.
  const edge = Math.min(14, r);
  const gas = (radius: number) => g.sigmaHI(radius) + g.sigmaH2(radius);
  const column = discDustRatioBudget(g, sun, dust) * gas(sun) * Math.exp((sun - edge) / 6.6);
  const budget = edge === r ? available : discDustRatioBudget(g, edge, dust);
  return budget > 0 ? available * Math.min(1, column / (gas(edge) * budget)) : 0;
}

export const SHEAR_SAMPLES = 16;
export const eddyStrain = (model: GalaxyPotential, r: number) =>
  model.sample('gamma', r) * model.sample('omega', r) / model.sample('nuZ', r);
function shearTable(model: GalaxyPotential, maxR: number) {
  const turn = new Array<number>(SHEAR_SAMPLES).fill(0), steps = 32;
  let angle = 0, omega = model.sample('omega', 0);
  for (let k = 1; k < SHEAR_SAMPLES; k++) {
    for (let j = 1; j <= steps; j++) {
      const r = maxR * ((k - 1 + j / steps) / (SHEAR_SAMPLES - 1)) ** 2;
      const next = model.sample('omega', r);
      const mid = maxR * ((k - 1 + (j - .5) / steps) / (SHEAR_SAMPLES - 1)) ** 2;
      angle += (next - omega) / model.sample('nuZ', mid);
      omega = next;
    }
    turn[k] = angle;
  }
  return { maxR, turn };
}

function buildTables(model: GalaxyPotential, g: GasProfiles, ctx: GalaxyStructureContext) {
  const { stars, mH2 } = g.masses;
  const ms = 10 ** (p.msSlope * Math.log10(stars) + p.msIntercept);
  const ep = p.epFraction * Math.min(p.msLimit, mH2 / g.masses.depletion / ms);
  const maxR = Math.max(12 * g.rd, g.rb + 10 * g.hOut);
  const edge = (i: number) => maxR * (i / bins) ** 1.5;
  const patterns = armPatterns(ctx);
  const bar = ctx.wBar ? barFlow(model, g, Math.max(ctx.params.barLen, p.barMinimum) * model.kpcPerUnit, ctx.params.bar) : null;
  const rings = Array.from({ length: bins }, (_, i) => {
    const lo = edge(i), hi = edge(i + 1), r = (lo + hi) / 2;
    const mass = (k: 'HI' | 'H2') => g.outside(k, lo) - (i === bins - 1 ? 0 : g.outside(k, hi));
    const dg = discDustRatio(g, r, ctx.params.dust);
    return { index: i, lo, hi, r, dg, mHI: mass('HI'), mH2: mass('H2'), lift: 1, ...mixedPattern(patterns, model, g, r, bar) };
  });
  const dustMass = rings.reduce((s, a) => s + (a.mHI * a.coldMean + a.mH2) * a.dg, 0);
  // Feedback lifts dust only where superbubbles break out of the layer,
  // above a star-formation surface density (Rossa & Dettmar 2003). Keep
  // the galaxy's lifted fraction; move it to where the threshold is met.
  const breakout = rings.map(a => {
    const sfr = g.sigmaH2(a.r) * 1e6 / g.masses.depletion;
    return smoothstep01(.5, 2, sfr / p.liftThreshold);
  });
  const lifted = rings.reduce((s, a, i) => s + a.mH2 * breakout[i]!, 0);
  for (const [i, a] of rings.entries()) a.lift = lifted ? breakout[i]! * mH2 / lifted : 1;
  let vertical: ReturnType<typeof solveVertical> | undefined;
  // MW thick dust exponential, arXiv:2509.14669 §5, 152 ± 7 pc.
  // source: ESTIMATE, external-disc extraplanar prior
  const epHeight = g.ring ? .152 : p.epHeight;
  return { rings, bar, maxR, ep, epHeight, dustMass, mH2, depletion: g.masses.depletion, profiles: g, kpcPerUnit: model.kpcPerUnit, shear: shearTable(model, maxR),
    get vertical() { return vertical ??= solveVertical(model, g); },
    set vertical(value: ReturnType<typeof solveVertical>) { vertical = value; },
  };
}

export type GasFieldTables = ReturnType<typeof buildTables>;
export const ringIndex = (t: GasFieldTables, r: number) =>
  Math.min(bins - 1, Math.floor(bins * (r / t.maxR) ** (2 / 3)));

function weight(a: Float64Array, u: number) {
  const i = Math.floor(u);
  return a[i % bins]! * (1 - u + i) + a[(i + 1) % bins]! * (u - i);
}

function blendRings(a: Float64Array, b: Float64Array, f: number, u: number) {
  return (1 - f) * weight(a, u) + f * weight(b, u);
}

export function radialPair(t: GasFieldTables, r: number) {
  const x = r / t.maxR;
  let j = Math.max(0, Math.min(bins - 2, Math.floor(bins * Math.cbrt(x*x) - .5)));
  while (j > 0 && r < t.rings[j]!.r) j--;
  while (j < bins - 2 && r >= t.rings[j+1]!.r) j++;
  const a = t.rings[j]!, b = t.rings[j + 1]!;
  const f = Math.max(0, Math.min(1, (r - a.r) / (b.r - a.r)));
  return { a, b, f, dg: a.dg + f * (b.dg - a.dg) };
}

export function modulation(row: ReturnType<typeof radialPair>, key: 'W' | 'HI' | 'H2' | 'carrying' | 'cold', phi: number) {
  return blendRings(row.a[key], row.b[key], row.f, (phi / turn % 1 + 2) * bins - .5);
}

export function azimuth(row: ReturnType<typeof radialPair>, atomic: boolean, q: number) {
  const key = atomic ? 'atomicCDF' : 'molecularCDF';
  const x = row.a[key], y = row.b[key];
  const at = (i: number) => x.values[i]! + row.f * (y.values[i]! - x.values[i]!);
  const shift = x.shift + row.f * (y.shift - x.shift);
  const target = ((q + 1) * bins + shift) % bins;
  let lo = 0, hi = bins - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (at(mid) < target) lo = mid + 1;
    else hi = mid;
  }
  const start = lo ? at(lo - 1) : 0;
  return turn * (lo + (target - start) / (at(lo) - start || 1)) / bins;
}

function column(t: GasFieldTables, phase: Phase, r: number, phi: number, a = radialPair(t, r)) {
  const g = t.profiles;
  if (phase === 'HI') return modulation(a, 'HI', phi) * atomicColumn(g, r);
  return molecularPhase(t, phase, a, molecularShare(g, r, phi, a));
}

function molecularShare(g: GasProfiles, r: number, phi: number, a: ReturnType<typeof radialPair>) {
  return modulation(a, 'H2', phi) * molecularColumn(g, r) / g.masses.mH2;
}

function molecularPhase(t: GasFieldTables, phase: 'H2' | 'ep', a: ReturnType<typeof radialPair>, molecular: number) {
  const lift = (1 - a.f) * a.a.lift + a.f * a.b.lift;
  return molecular * (phase === 'H2' ? t.mH2 : a.dg ? lift * t.ep * t.dustMass / a.dg : 0);
}

// The Local Bubble around the Sun, for scenes that place the observer in
// the Milky Way (params.localBubble). Scene units; north is +z.
export interface Bubble { centre: [number, number, number]; radius: number; north: number; south: number; shell: number }
export function localBubble(ctx: GalaxyStructureContext, kpcPerUnit: number): Bubble | null {
  const strength = ctx.params.localBubble ?? 0;
  if (!(strength > 0)) return null;
  const unit = (pc: number) => strength * pc / 1000 / kpcPerUnit;
  return { centre: [MILKY_WAY.r0Kpc / kpcPerUnit, 0, MILKY_WAY.zSunKpc / kpcPerUnit],
    radius: unit(p.bubbleRadius), north: unit(p.bubbleNorth), south: unit(p.bubbleSouth), shell: unit(p.bubbleShell) };
}
export function bubbleFactor(b: Bubble | null, x: number, y: number, z: number) {
  if (!b) return 1;
  const dx = x - b.centre[0], dy = y - b.centre[1], dz = z - b.centre[2];
  const outside = Math.max(b.radius, b.north, b.south) + Math.max(b.shell, 1e-6);
  if (Math.abs(dx) > outside || Math.abs(dy) > outside || Math.abs(dz) > outside) return 1;
  const plane = dx * dx + dy * dy, h = dz / (dz > 0 ? b.north : b.south);
  const q = Math.sqrt(plane / (b.radius * b.radius) + h * h);
  if (!q) return 0;
  const offset = Math.sqrt(plane + dz * dz) * (1 - 1 / q);
  return smoothstep01(-b.shell / 2, b.shell / 2, offset);
}

type Layer = ReturnType<typeof verticalPair>['a']['HI'];
function slope(a: Float64Array, b: Float64Array, blend: number, i: number) {
  return (1 - blend) * (a[i + 1]! - a[i]!) + blend * (b[i + 1]! - b[i]!);
}

function layerDensity(a: Layer, b: Layer, blend: number, height: number, sigma: number) {
  const step = a.step + blend * (b.step - a.step);
  const u = height / step - .5, j = Math.floor(u);
  if (j >= 15) return 0;
  const left = slope(a.cdf, b.cdf, blend, Math.max(j, 0));
  const right = j >= 14 ? 0 : slope(a.cdf, b.cdf, blend, j + 1);
  return sigma * (left + (u - j) * (right - left)) / (2 * step);
}

function density(t: GasFieldTables, ctx: GalaxyStructureContext, x: number, y: number, z: number,
  phase?: Phase, bubble?: Bubble | null, radius = Math.hypot(x, y)) {
  const r = radius * t.kpcPerUnit, phi = Math.atan2(y, x);
  const height = Math.abs(z - evalYoungMidplaneZ(ctx, radius, phi, x, y)) * t.kpcPerUnit * 1000;
  const v = verticalPair(t.vertical, r), pair = radialPair(t, r);
  const u = (phi / turn + 2) * bins - .5;
  const {a, b, f} = pair;
  const hi = phase === undefined || phase === 'HI' ?
    layerDensity(v.a.HI, v.b.HI, v.blend, height, blendRings(a.HI,b.HI,f,u) * atomicColumn(t.profiles,r)) : 0;
  if (phase === 'HI') return hi;
  const molecular = blendRings(a.H2,b.H2,f,u) * molecularColumn(t.profiles,r) / t.profiles.masses.mH2;
  const h2 = phase === 'ep' ? 0 :
    layerDensity(v.a.H2, v.b.H2, v.blend, height, molecularPhase(t, 'H2', pair, molecular));
  if (phase === 'H2') return h2;
  const ep = molecularPhase(t, 'ep', pair, molecular) * Math.exp(-height / (1000 * t.epHeight)) / (2000 * t.epHeight);
  if (phase === 'ep') return ep;
  const cavity = bubble === undefined ? localBubble(ctx, t.kpcPerUnit) : bubble;
  const disc = hi * blendRings(a.carrying, b.carrying, f, u) + h2;
  return pair.dg * ((1 - t.ep) * disc + ep) * bubbleFactor(cavity, x, y, z);
}

export function localDust(ctx: GalaxyStructureContext, x: number, y: number, z: number, bubble?: Bubble | null, radius?: number) {
  return density(ctx.gas!.tables, ctx, x, y, z, undefined, bubble, radius);
}

export class AnalyticDiscGas implements GasField {
  solarLayer?: Float32Array;
  referenceDensity = 0;
  ionised = { photons: 0, diffuse: 0, ha: 0, hb: 0, hydrogen: 0, mapped: 0, mappedStars: 0 };
  catalogue?: ReturnType<typeof import('../../subsystems/gas-dust').emitGasFieldDust>['diagnostics'];
  readonly tables: GasFieldTables;
  readonly kpcPerUnit: number;
  readonly frame: GalaxyStructureContext;

  constructor(readonly model: GalaxyPotential, g: GasProfiles, ctx: GalaxyStructureContext) {
    this.kpcPerUnit = model.kpcPerUnit;
    this.frame = { ...ctx, gas: null };
    Object.defineProperties(this, {
      catalogue: { enumerable: false, writable: true },
      frame: { enumerable: false },
      model: { enumerable: false },
    });
    this.tables = isAccepted(ctx.params) ? accepted.buildTables(model, g, ctx) : buildTables(model, g, ctx);
  }
  serialisable() { return this.tables; }
  sigma(k: Phase, r: number, phi: number) { return column(this.tables, k, r, phi); }
  rho(k: Phase, x: number, y: number, z: number) { return density(this.tables, this.frame, x, y, z, k); }
  dustRho(x: number, y: number, z: number) { return density(this.tables, this.frame, x, y, z); }
  tauFaceOn(r: number, phi: number) {
    const t = this.tables;
    return KAPPA_D * radialPair(t, r).dg *
      ((1 - t.ep) * (this.sigma('HI', r, phi) * modulation(radialPair(t, r), 'carrying', phi) + this.sigma('H2', r, phi)) +
        this.sigma('ep', r, phi));
  }
  /**
   * Face-on tau_V of the diffuse dust only: the atomic carrier, the
   * diffuse molecular disc (diffuseH2, Pety+2013) and the lifted layer.
   * The rest of the molecular dust is the clumped component (clouds and
   * star-forming regions), which radiative-transfer fits of discs do not
   * see as a smooth layer (Popescu+2011 arXiv:1011.2942); their central
   * face-on tau compares with this one.
   */
  diffuseTauFaceOn(r: number, phi: number) {
    const t = this.tables;
    return KAPPA_D * radialPair(t, r).dg *
      ((1 - t.ep) * (this.sigma('HI', r, phi) * modulation(radialPair(t, r), 'carrying', phi) +
        p.diffuseH2 * this.sigma('H2', r, phi)) + this.sigma('ep', r, phi));
  }
  annulusMass(phase: Phase, lo: number, hi: number): number {
    const t = this.tables, g = t.profiles;
    if (phase !== 'ep') return g.outside(phase, lo) - g.outside(phase, hi);
    return t.rings.reduce((s, a) => a.dg && a.lo < hi && a.hi > lo ?
      s + this.annulusMass('H2', Math.max(lo, a.lo), Math.min(hi, a.hi)) * t.ep * t.dustMass / (a.dg * t.mH2) : s, 0);
  }
}
