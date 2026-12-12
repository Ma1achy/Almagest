import { params as p } from '../data/params';
import type { GalaxyPotential } from '../potential';
import { MYR_PER_KPC_PER_KMS } from '../units';
import { armResponse } from './arm-response';
import { dustToGas, KAPPA_D, oh12 } from './metallicity';
import { leroyPressure } from './pressure';
import type { GasProfiles } from './profiles';
import { solveVertical, verticalAt } from './vertical';
import {
  ringSpurs, barDustSpine, evalBarSweptGap, evalDiscWarpZ, evalSpiralKinematics, evalSpiralResponse,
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
  const lane = gaussian((y - spine) / (p.laneWidth * length));
  const x2 = gaussian((Math.hypot(x / p.x2Ratio, y) - ring) / (p.ringWidth * length));
  return evalBarSweptGap(ctx, r * Math.cos(phi), r * Math.sin(phi)) *
    (1 + ctx.params.bar * (p.laneShare * lane + p.ringShare * x2) * length / (p.ringWidth * length));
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
  const W = vector(), HI = vector(), H2 = vector();
  const activity = ctx.armsEff ? Math.min(1, ctx.params.armStrength) * (1 - ctx.wFlocc) : 0;
  const barGate = 1 - ctx.wBar * (1 - smoothstep01(ctx.params.barLen, ctx.params.barLen + p.barTransition, sceneR));
  for (let i = 0; i < bins; i++) {
    const phi = turn * (i + .5) / bins;
    const sp = evalSpiralResponse(ctx, sceneR, phi, phase);
    const centre = spiralArmAngleAtR(ctx, sp.nearestArm, sceneR, phase);
    const u = ((phi - centre) * arms * ctx.winding * Math.sign(mach) / turn % 1 + 1) % 1 * bins;
    const j = Math.floor(u), a = response.profile[j]!;
    const shock = a + (u - j) * (response.profile[(j + 1) % bins]! - a);
    const fl = ctx.wFlocc ? evalFlocculentResponse(ctx, sceneR, phi).fleece : 0;
    const branch = ctx.armBranches.length ? sp.ridge : 0;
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
    const legacy = 1 + p.spurWeight * branch + p.floccWeight * ctx.wFlocc * fl;
    const nuclear = sceneR > p.nuclearInner && sceneR < p.nuclearOuter ?
      1 + gaussian(Math.sin(Math.max(p.nuclearArms, arms) * (phi - ctx.barAngleRad -
        ctx.winding * Math.log(sceneR / p.nuclearInner) / p.nuclearTangent) / 2) / p.nuclearWidth) : 1;
    const excess = shock - 1 + wake * Math.max(0, response.profile[0]! - 1);
    W[i] = (1 + activity * barGate * excess) * legacy * nuclear * barWeight(ctx, sceneR, phi);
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
  for (let i = 0; i < bins; i++) HI[i] = 1 + p.hiResponse * (HI[i]! - 1);
  return { HI, H2, W, peak: Math.max(...W) };
}

function buildTables(model: GalaxyPotential, g: GasProfiles, ctx: GalaxyStructureContext) {
  const { stars, mH2 } = g.masses;
  const ms = 10 ** (p.msSlope * Math.log10(stars) + p.msIntercept);
  const ep = p.epFraction * Math.min(p.msLimit, mH2 / p.depletion / ms);
  const maxR = Math.max(12 * g.rd, g.rb + 10 * g.hOut);
  const edge = (i: number) => maxR * (i / bins) ** 1.5;
  const rings = Array.from({ length: bins }, (_, i) => {
    const lo = edge(i), hi = edge(i + 1), r = (lo + hi) / 2;
    const mass = (k: 'HI' | 'H2') => g.outside(k, lo) - (i === bins - 1 ? 0 : g.outside(k, hi));
    const dg = dustToGas(oh12(g, r), ctx.params.dust);
    return { lo, hi, r, dg, mHI: mass('HI'), mH2: mass('H2'), ...ringWeights(ctx, model, g, r) };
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

// The LOD worker receives plain data. Keep every lookup independent
// of prototype methods and of the G1b geometry switch.
function column(t: GasFieldTables, phase: Phase, r: number, phi: number) {
  const g = t.profiles, a = t.rings[ringIndex(t, r)]!;
  if (phase === 'HI') return weight(a.HI, phi) * g.hi0 * Math.exp(-Math.max(0, r - g.rb) / g.hOut);
  const molecular = weight(a.H2, phi) * Math.exp(-r / g.lH2) / (turn * g.lH2 ** 2 * 1e6);
  // ep is lifted dust, expressed as an equivalent column at local D/G.
  return molecular * (phase === 'H2' ? t.mH2 : a.dg ? t.ep * t.dustMass / a.dg : 0);
}

function density(t: GasFieldTables, ctx: GalaxyStructureContext, x: number, y: number, z: number, phase?: Phase) {
  const radius = Math.hypot(x, y), r = radius * t.kpcPerUnit, phi = Math.atan2(y, x);
  const height = Math.abs(z - evalDiscWarpZ(ctx, radius, phi)) * t.kpcPerUnit * 1000;
  const v = verticalAt(t.vertical, r);
  const layer = (k: 'HI' | 'H2') => {
    const f = v[k], j = Math.floor(height / f.step);
    if (j >= 15) return 0;
    return column(t, k, r, phi) * (f.cdf[j + 1]! - f.cdf[j]!) / (2 * f.step);
  };
  if (phase === 'HI' || phase === 'H2') return layer(phase);
  const ep = column(t, 'ep', r, phi) * Math.exp(-height / (1000 * p.epHeight)) / (2000 * p.epHeight);
  if (phase === 'ep') return ep;
  return t.rings[ringIndex(t, r)]!.dg * ((1 - t.ep) * (layer('HI') + layer('H2')) + ep);
}

export function localDust(ctx: GalaxyStructureContext, x: number, y: number, z: number) {
  return density(ctx.gas!.tables, ctx, x, y, z);
}

export class AnalyticDiscGas implements GasField {
  referenceDensity = 0;
  catalogue?: ReturnType<typeof import('../../subsystems/gas-dust').emitGasFieldDust>['diagnostics'];
  readonly tables: GasFieldTables;
  readonly kpcPerUnit: number;
  readonly frame: GalaxyStructureContext;

  constructor(readonly model: GalaxyPotential, g: GasProfiles, ctx: GalaxyStructureContext) {
    this.kpcPerUnit = model.kpcPerUnit;
    this.frame = { ...ctx, gas: null };
    this.tables = buildTables(model, g, ctx);
  }
  serialisable() { return this.tables; }
  sigma(k: Phase, r: number, phi: number) { return column(this.tables, k, r, phi); }
  rho(k: Phase, x: number, y: number, z: number) { return density(this.tables, this.frame, x, y, z, k); }
  dustRho(x: number, y: number, z: number) { return density(this.tables, this.frame, x, y, z); }
  tauFaceOn(r: number, phi: number) {
    const t = this.tables;
    return KAPPA_D * t.rings[ringIndex(t, r)]!.dg *
      ((1 - t.ep) * (this.sigma('HI', r, phi) + this.sigma('H2', r, phi)) + this.sigma('ep', r, phi));
  }
  annulusMass(phase: Phase, lo: number, hi: number): number {
    const t = this.tables, g = t.profiles;
    if (phase !== 'ep') return g.outside(phase, lo) - g.outside(phase, hi);
    return t.rings.reduce((s, a) => a.dg && a.lo < hi && a.hi > lo ?
      s + this.annulusMass('H2', Math.max(lo, a.lo), Math.min(hi, a.hi)) * t.ep * t.dustMass / (a.dg * t.mH2) : s, 0);
  }
}
