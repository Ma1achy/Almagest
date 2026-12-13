import { params as p } from '../data/params';
import type { GalaxyPotential } from '../potential';
import { MYR_PER_KPC_PER_KMS } from '../units';
import { randF32 } from '../../../rosse-core/rng';
import { STREAM_PHOTO_DUST } from '../../../rosse-core/streams';
import { armResponse } from './arm-response';
import { dustToGas, KAPPA_D, oh12 } from './metallicity';
import { leroyPressure } from './pressure';
import type { GasProfiles } from './profiles';
import { solveVertical, verticalAt } from './vertical';
import {
  buildGalaxyStructureContext, ringSpurs, barDustSpine, evalBarSweptGap, evalDiscWarpZ, evalSpiralKinematics,
  evalFlocculentResponse, smoothstep01, spiralArmAngleAtR, type GalaxyStructureContext,
} from '../../subsystems/galaxy-field';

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
const vector = () => new Float64Array(bins);
const gaussian = (x: number) => Math.exp(-.5 * x * x);
function normalise(a: Float64Array) {
  const mean = a.reduce((s, v) => s + v) / bins;
  if (!mean) return a.fill(1);
  for (let i = 0; i < bins; i++) a[i]! /= mean;
}

// Reuse the legacy lane geometry as a density modulation. Its integral
// is divided out below, so the bars cannot add molecular mass.
function barWeight(ctx: GalaxyStructureContext, r: number, phi: number) {
  const length = Math.max(ctx.params.barLen, p.barMinimum);
  if (ctx.wBar === 0 || r >= length) return 1;
  const x = r * Math.cos(phi - ctx.barAngleRad), y = r * Math.sin(phi - ctx.barAngleRad);
  const ring = ctx.rings?.x2 ?? p.x2Fraction * length;
  const t = Math.max(0, (Math.abs(x) / length - p.laneStart) / (1 - p.laneStart));
  const [, spine] = barDustSpine(ctx, x < 0 ? -1 : 1, t, length);
  const lane = gaussian((y - spine) / (p.laneWidth * length)) *
    smoothstep01(0, p.laneStart, Math.abs(x) / length);
  const x2 = gaussian((Math.hypot(x / p.x2Ratio, y) - ring) / (p.ringWidth * length));
  const swept = evalBarSweptGap(ctx, r * Math.cos(phi), r * Math.sin(phi)) *
    (1 + ctx.params.bar * (p.laneShare * lane + p.ringShare * x2) * length / (p.ringWidth * length));
  return 1 + (swept - 1) * (1 - smoothstep01(.88, 1, r / length));
}

function ringWeights(ctx: GalaxyStructureContext, m: GalaxyPotential, g: GasProfiles, r: number) {
  const sceneR = r / m.kpcPerUnit, arms = Math.max(1, ctx.armsEff);
  const sin = ctx.tanPitch / Math.hypot(1, ctx.tanPitch);
  const omega = m.sample('omega', r), pattern = m.sample('omega', ctx.rCorotation * m.kpcPerUnit);
  const mach = r * (omega - pattern) * sin / p.cEff;
  const limit = p.qsUnbarredMax + ctx.wBar * (p.qsBase + p.qsSlope - p.qsUnbarredMax);
  const qs = Math.min(limit, p.qsBase + p.qsSlope * ctx.params.armStrength);
  const response = armResponse(mach, qs, m.sample('gamma', r), sin, turn * r * omega * sin / (arms * p.cEff), arms);
  const phase = evalSpiralKinematics(ctx, sceneR).dustPhaseRad;
  const upstream = ringSpurs(ctx, sceneR, phase);
  const drift = ctx.winding * (omega - pattern) * p.lifetime / MYR_PER_KPC_PER_KMS;
  const W = vector(), HI = vector(), H2 = vector(), lanes = vector(), fragments = vector();
  const activity = ctx.armsEff ? Math.max(0, Math.min(1, ctx.params.armStrength)) * (1 - ctx.wFlocc) : 0;
  const ring = Math.max(.1, ctx.params.ringR);
  const oval = .12 * ctx.wBar;
  const barGate = 1 - ctx.wBar * (1 - smoothstep01(ctx.params.barLen, ctx.params.barLen + p.barTransition, sceneR));
  // Sample the arm phase once per arm and radius. Blend the registered
  // shock profiles where two arms compete, so no nearest-arm switch can
  // advect a whole sheet. Corotation suppresses the reversal continuously.
  // Cull wavelets once per radius, before evaluating all 64 azimuths.
  const local = { ...ctx, flocWavelets: ctx.flocWavelets.filter(w => Math.abs(sceneR - w.r0) <= 3.8 * w.sigR) };
  const centres = ctx.arms.map((_, k) => spiralArmAngleAtR(ctx, k, sceneR, phase));
  const compression = mach * mach / (1 + mach * mach);
  const direction = ctx.winding * Math.sign(mach) * arms * bins / turn;
  for (let i = 0; i < bins; i++) {
    const phi = turn * (i + .5) / bins;
    let shock = 0, norm = 0, lane = 0;
    for (const centre of centres) {
      const d = phi - centre;
      const offset = d - turn * Math.round(d / turn);
      const u = (offset * direction % bins + bins) % bins;
      const j = Math.floor(u), a = response.profile[j]!;
      const w = gaussian(offset * arms / 1.35);
      norm += w;
      shock += w * (a + (u - j) * (response.profile[(j + 1) % bins]! - a));
      lane += gaussian(r * sin * offset / .095);
    }
    shock = 1 + compression * (shock / (norm || 1) - 1);
    const fl = ctx.wFlocc || activity ? evalFlocculentResponse(local, sceneR, phi).fleece : 0;
    // A finite residence time leaves both a compressed front and a
    // dispersed molecular component. Use the same seeded short segments
    // as the star-forming complexes, including in grand-design discs.
    lanes[i] = lane * compression;
    fragments[i] = 1 + 3 * Math.max(0, Math.min(1, ctx.params.flocc)) * fl ** 2;

    // Carry an arm overdensity away from the shock with the gas in
    // the rotating pattern. Average the upstream source over surviving
    // ages. Differential rotation winds this wake without prescribing
    // its downstream pitch. Spur launch sites are still the G1 seeds.
    let wake = 0;
    if (activity && ctx.spurs.length) {
      for (const age of [.5 - 1 / Math.sqrt(12), .5 + 1 / Math.sqrt(12)]) {
        wake += upstream(phi - drift * age) / 2;
      }
    }
    const fragmentsGain = 1 + p.floccWeight * ctx.wFlocc * fl;
    const nuclear = 1 + smoothstep01(p.nuclearInner, 2 * p.nuclearInner, sceneR) *
      (1 - smoothstep01(.8 * p.nuclearOuter, p.nuclearOuter, sceneR)) *
      gaussian(Math.sin(Math.max(p.nuclearArms, arms) * (phi - ctx.barAngleRad -
        ctx.winding * Math.log(sceneR / p.nuclearInner) / p.nuclearTangent) / 2) / p.nuclearWidth);
    // An oval orbit crowding term grows from zero with the ring weight.
    const ringRadius = sceneR * (1 - oval * Math.cos(2 * (phi - ctx.barAngleRad)));
    const crowding = 1 + 2 * Math.max(0, ctx.params.ring) *
      gaussian((ringRadius - ring) / (.08 * ring));
    const excess = shock - 1 + wake * Math.max(0, response.profile[0]! - 1);
    W[i] = (1 + activity * barGate * excess) * fragmentsGain * nuclear * crowding * barWeight(ctx, sceneR, phi);
  }
  normalise(W);
  const hi = g.sigmaHI(r), h2 = g.sigmaH2(r), stars = m.stars.surfaceDensity(r) / 1e6;
  const meanP = leroyPressure(hi + h2, stars, g.rd);
  for (let i = 0; i < bins; i++) {
    const w = W[i]!;
    const q = (leroyPressure((hi + h2) * w, stars, g.rd) / meanP) ** p.pressureIndex;
    // Avoid loss of the minority phase in molecular-dominated cells.
    const total = hi + h2 * q;
    H2[i] = total ? w * h2 * q / total : w;
    HI[i] = total ? w * hi / total : w;
  }
  // Spread the molecular response over the distance travelled in one
  // cloud lifetime at the effective gas speed. Convert the width normal
  // to the arm into azimuthal bins at this radius. Wrap across phase zero.
  const sigma = p.cEff * p.lifetime / MYR_PER_KPC_PER_KMS * bins / (turn * r * sin);
  const reach = Math.min(bins / 2, Math.ceil(4 * sigma));
  const raw = H2.slice();
  for (let j = 1; j <= reach; ++j) {
    const w = gaussian(j / sigma) * (j === bins / 2 ? .5 : 1);
    for (let i = 0; i < bins; ++i) {
      H2[i]! += w * (raw[(i + j) % bins]! + raw[(i + bins - j) % bins]!);
    }
  }
  normalise(H2);
  normalise(HI);
  normalise(fragments);
  // Soft morphology parameters. Let an increasingly strong pattern
  // redistribute gas into a narrow (95 pc sigma) front and fragments.
  // Never normalise a vanishingly weak front to a finite mass share.
  const mixed = .6 * activity * barGate;
  const front = .40 * mixed * Math.min(1, 1.4 * Math.max(...lanes)) * smoothstep01(.25, 1, r / g.rd);
  const atomic = p.hiResponse * hi / (hi + h2 || 1);
  normalise(lanes);
  for (let i = 0; i < bins; i++) {
    H2[i] = (1 - mixed) * H2[i]! + (mixed - front) * fragments[i]! + front * lanes[i]!;
    HI[i] = fragments[i]! + atomic * (HI[i]! - fragments[i]!);
  }
  return { HI, H2, W };
}

// Cross-fade complete normalised endpoint patterns. Both are generated
// from the same seed, using the structure subsystem's own spiral phases.
export function armPatterns(ctx: GalaxyStructureContext) {
  const arms = Math.max(0, Math.min(ctx.params.arms, ctx.params.unrestricted ? Infinity : 8));
  if (Number.isInteger(arms)) return [{ ctx, weight: 1 }];
  const f = smoothstep01(0, 1, arms % 1);
  return [Math.floor(arms), Math.ceil(arms)].map((n, i) => ({
    ctx: buildGalaxyStructureContext({ ...ctx.params, arms: n }, true, true),
    weight: i ? f : 1 - f,
  }));
}

// Resolve shock widths lost when a radial cell straddles a spiral.
// Transport parcels within a ring so its phase mass is unchanged.
// The displacement vanishes at the edge of each arm's catchment.
// Use the signed shock phase (inner edge inside corotation), with a
// weak compression through corotation to represent orbital crowding.
const geometry = new WeakMap<AnalyticDiscGas, ReturnType<typeof armPatterns>>();
export function shockAngle(field: AnalyticDiscGas, r: number, phi: number, coupling: number) {
  const ctx = field.frame;
  if (!ctx.armsEff || !ctx.params.armStrength || !coupling) return phi;
  let patterns = geometry.get(field);
  if (!patterns) geometry.set(field, patterns = armPatterns(ctx));
  const radius = r / field.kpcPerUnit;
  let delta = 0;
  for (const pattern of patterns) {
    const c = pattern.ctx;
    if (!c.armsEff) continue;
    const kin = evalSpiralKinematics(c, radius);
    const sinPitch = c.tanPitch / Math.sqrt(1 + c.tanPitch ** 2);
    const reach = Math.min(5.5 / c.armsEff, 1.18 / (sinPitch * r), Math.PI);
    const strength = pattern.weight * (.52 + .48 * kin.shockGate) *
      smoothstep01(0, .78, c.params.armStrength) * (1 - .85 * c.wFlocc) *
      (1 - c.wBar * (1 - smoothstep01(.75, 1.12, radius / Math.max(.25, c.params.barLen))));
    for (let k = 0; k < c.armsEff; k++) {
      // Corrugate the front on complex and cloud scales. The two
      // sides of a fork have the same sense of orbital drift.
      const phase = c.arms[k]!.wigglePhase;
      const bend = (.048 * Math.sin(6 * r + phase) + .021 * Math.sin(15 * r - phase)) /
        Math.max(.35, r * sinPitch);
      const centre = spiralArmAngleAtR(c, k, radius, kin.dustPhaseRad + bend);
      const t = centre - phi;
      const d = t - turn * Math.round(t / turn);
      delta += strength * (.92 + .08 * Math.sin(4 * r + phase)) * d * (1 - smoothstep01(.38, 1, Math.abs(d) / reach));
    }
  }
  return phi + coupling * delta;
}

function mixedPattern(patterns: ReturnType<typeof armPatterns>, model: GalaxyPotential, g: GasProfiles, r: number, index: number) {
  const first = patterns[0]!;
  const base = ringWeights(first.ctx, model, g, r);
  if (patterns[1]) {
    const second = patterns[1];
    const other = ringWeights(second.ctx, model, g, r);
    for (const k of ['HI', 'H2', 'W'] as const) for (let i = 0; i < bins; i++)
      base[k][i] = first.weight * base[k][i]! + second.weight * other[k][i]!;
  }
  const { HI, H2, W } = base;
  // The polar mesh is a material grid. Use one seeded lognormal draw
  // per element for both phases, with a stronger compressive response
  // in H2. The small positive tail approximates intermittent collapse.
  // Normalise *after* adding structure to preserve each phase integral.
  const seed = first.ctx.params.seed;
  for (let j = 0; j < bins; j++) {
    const id = index * bins + j;
    const z = Math.sqrt(-2 * Math.log(Math.max(1e-9, randF32(seed, STREAM_PHOTO_DUST, id, 54)))) *
      Math.cos(turn * randF32(seed, STREAM_PHOTO_DUST, id, 55));
    const log = .3 * z + .12 * Math.max(0, z - 1.5) ** 2;
    HI[j]! *= Math.exp(.45 * log);
    H2[j]! *= Math.exp(log);
  }
  normalise(HI);
  normalise(H2);
  // Shared inverse transform for GMCs, associations and diffuse parcels.
  function cumulative(a: Float64Array) {
    let sum = 0;
    const values = a.map(x => sum += x);
    // Remove the mean displacement from uniform rank. This avoids
    // dragging the whole ring when a shock crosses the angular origin.
    const shift = values.reduce((s, x, i) => s + x - i - 1, 0) / bins;
    return { values, shift };
  }
  return { HI, H2, W, peak: Math.max(...W), atomicCDF: cumulative(HI), molecularCDF: cumulative(H2) };
}

// The fibre abundance fit applies to HII regions. For an enriched
// atomic disc try a mixed neutral reservoir instead of extrapolating
// that gradient into HI. Fall back to the low-metallicity law in
// dwarfs and outside the optical disc.
export function discDustRatio(g: GasProfiles, r: number, dust: number) {
  const x = oh12(g, r);
  const prior = dustToGas(x, dust);
  // Adopt 0.88% dust mass fraction for enriched neutral gas.
  const neutral = .0088 * Math.min(p.dgLimit, Math.max(0, dust / p.dustRef));
  const fraction = g.sigmaHI(r) / (g.sigmaHI(r) + g.sigmaH2(r) || 1);
  const mix = smoothstep01(7.95, 8.13, x) * smoothstep01(-.025, .54, fraction) *
    (1 - smoothstep01(.82, 1.20, r / g.r25));
  return prior + mix * (neutral - prior);
}

function buildTables(model: GalaxyPotential, g: GasProfiles, ctx: GalaxyStructureContext) {
  const { stars, mH2 } = g.masses;
  const ms = 10 ** (p.msSlope * Math.log10(stars) + p.msIntercept);
  const ep = p.epFraction * Math.min(p.msLimit, mH2 / p.depletion / ms);
  const maxR = Math.max(12 * g.rd, g.rb + 10 * g.hOut);
  const edge = (i: number) => maxR * (i / bins) ** 1.5;
  const patterns = armPatterns(ctx);
  const rings = Array.from({ length: bins }, (_, i) => {
    const lo = edge(i), hi = edge(i + 1), r = (lo + hi) / 2;
    const mass = (k: 'HI' | 'H2') => g.outside(k, lo) - (i === bins - 1 ? 0 : g.outside(k, hi));
    const dg = discDustRatio(g, r, ctx.params.dust);
    return { index: i, lo, hi, r, dg, mHI: mass('HI'), mH2: mass('H2'), ...mixedPattern(patterns, model, g, r, i) };
  });
  const dustMass = rings.reduce((s, a) => s + (a.mHI + a.mH2) * a.dg, 0);
  // In catalogue generation the measured stellar height arrives after
  // the light pass. Only standalone contexts need the G0 prior. Cloning
  // reads the accessor once and transfers plain arrays to the worker.
  let vertical: ReturnType<typeof solveVertical> | undefined;
  return { rings, maxR, ep, dustMass, mH2, profiles: g, kpcPerUnit: model.kpcPerUnit,
    get vertical() { return vertical ??= solveVertical(model, g); },
    set vertical(value: ReturnType<typeof solveVertical>) { vertical = value; },
  };
}

export type GasFieldTables = ReturnType<typeof buildTables>;
export const ringIndex = (t: GasFieldTables, r: number) =>
  Math.min(bins - 1, Math.floor(bins * (r / t.maxR) ** (2 / 3)));

function weight(a: Float64Array, phi: number) {
  const u = (phi / turn % 1 + 2) * bins - .5;
  const i = Math.floor(u);
  return a[i % bins]! * (1 - u + i) + a[(i + 1) % bins]! * (u - i);
}

// Interpolate between centres (not edges) of the stretched mesh.
// Use these same two rows for the inverse angular CDF and opacity.
export function radialPair(t: GasFieldTables, r: number) {
  const i = ringIndex(t, r);
  const j = Math.max(0, Math.min(bins - 2, r < t.rings[i]!.r ? i - 1 : i));
  const a = t.rings[j]!, b = t.rings[j + 1]!;
  const f = Math.max(0, Math.min(1, (r - a.r) / (b.r - a.r)));
  return { a, b, f, dg: a.dg + f * (b.dg - a.dg) };
}

export function modulation(row: ReturnType<typeof radialPair>, key: 'W' | 'HI' | 'H2', phi: number) {
  return (1 - row.f) * weight(row.a[key], phi) + row.f * weight(row.b[key], phi);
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

// The LOD worker receives plain data. Keep every lookup independent
// of prototype methods and of the G1b geometry switch.
function column(t: GasFieldTables, phase: Phase, r: number, phi: number, a = radialPair(t, r)) {
  const g = t.profiles;
  if (phase === 'HI') return modulation(a, 'HI', phi) * g.hi0 * Math.exp(-Math.max(0, r - g.rb) / g.hOut);
  const molecular = modulation(a, 'H2', phi) * Math.exp(-r / g.lH2) / (turn * g.lH2 ** 2 * 1e6);
  // ep is lifted dust, expressed as an equivalent column at local D/G.
  return molecular * (phase === 'H2' ? t.mH2 : a.dg ? t.ep * t.dustMass / a.dg : 0);
}

function density(t: GasFieldTables, ctx: GalaxyStructureContext, x: number, y: number, z: number, phase?: Phase) {
  const radius = Math.hypot(x, y), r = radius * t.kpcPerUnit, phi = Math.atan2(y, x);
  const height = Math.abs(z - evalDiscWarpZ(ctx, radius, phi)) * t.kpcPerUnit * 1000;
  const v = verticalAt(t.vertical, r), pair = radialPair(t, r);
  const layer = (k: 'HI' | 'H2') => {
    const f = v[k], u = height / f.step - .5, j = Math.floor(u);
    if (j >= 15) return 0;
    const slope = (i: number) => i >= 15 ? 0 :
      (1 - f.blend) * (f.cdf[i + 1]! - f.cdf[i]!) + f.blend * (f.next[i + 1]! - f.next[i]!);
    const left = slope(Math.max(j, 0));
    return column(t, k, r, phi, pair) * (left + (u - j) * (slope(j + 1) - left)) / (2 * f.step);
  };
  if (phase === 'HI' || phase === 'H2') return layer(phase);
  const ep = column(t, 'ep', r, phi, pair) * Math.exp(-height / (1000 * p.epHeight)) / (2000 * p.epHeight);
  if (phase === 'ep') return ep;
  return pair.dg * ((1 - t.ep) * (layer('HI') + layer('H2')) + ep);
}

export function localDust(ctx: GalaxyStructureContext, x: number, y: number, z: number) {
  return density(ctx.gas!.tables, ctx, x, y, z);
}

export class AnalyticDiscGas implements GasField {
  referenceDensity = 0;
  // Unattenuated, pre-template ionisation ledger. The emitting regions
  // are sub-resolution tracers, not additional gravitating mass.
  ionised = { photons: 0, diffuse: 0, ha: 0, hb: 0, hydrogen: 0 };
  catalogue?: ReturnType<typeof import('../../subsystems/gas-dust').emitGasFieldDust>['diagnostics'];
  readonly tables: GasFieldTables;
  readonly kpcPerUnit: number;
  readonly frame: GalaxyStructureContext;

  constructor(readonly model: GalaxyPotential, g: GasProfiles, ctx: GalaxyStructureContext) {
    this.kpcPerUnit = model.kpcPerUnit;
    // A worker only queries the continuous tables. Avoid cloning thousands
    // of diagnostic cloud records and the generator back-reference per edit.
    this.frame = { ...ctx, gas: null };
    Object.defineProperties(this, {
      catalogue: { enumerable: false, writable: true },
      frame: { enumerable: false },
      model: { enumerable: false },
    });
    this.tables = buildTables(model, g, ctx);
  }
  serialisable() { return this.tables; }
  sigma(k: Phase, r: number, phi: number) { return column(this.tables, k, r, phi); }
  rho(k: Phase, x: number, y: number, z: number) { return density(this.tables, this.frame, x, y, z, k); }
  dustRho(x: number, y: number, z: number) { return density(this.tables, this.frame, x, y, z); }
  tauFaceOn(r: number, phi: number) {
    const t = this.tables;
    return KAPPA_D * radialPair(t, r).dg *
      ((1 - t.ep) * (this.sigma('HI', r, phi) + this.sigma('H2', r, phi)) + this.sigma('ep', r, phi));
  }
  annulusMass(phase: Phase, lo: number, hi: number): number {
    const t = this.tables, g = t.profiles;
    if (phase !== 'ep') return g.outside(phase, lo) - g.outside(phase, hi);
    return t.rings.reduce((s, a) => a.dg && a.lo < hi && a.hi > lo ?
      s + this.annulusMass('H2', Math.max(lo, a.lo), Math.min(hi, a.hi)) * t.ep * t.dustMass / (a.dg * t.mH2) : s, 0);
  }
}
