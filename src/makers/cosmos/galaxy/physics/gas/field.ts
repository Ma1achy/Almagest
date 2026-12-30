import { birthGas } from '../birth-gas';
import { params as p } from '../data/params';
import type { GalaxyPotential } from '../potential';
import { MILKY_WAY } from '../../catalogue/milky-way';
import { params as catalogueParams } from '../../generator/params';
import { isAccepted } from '../../generator';
import * as accepted from '../../generator/gas/field';
import { barFlow, type BarFlow } from './flow/bar';
import { dustToGas, KAPPA_D, oh12 } from './light/metallicity';
import { type GasProfiles } from './profiles';
import { solveVertical } from './flow/vertical';
import { smoothstep01, type GalaxyStructureContext } from '../../subsystems/disc-pattern';
import { discPattern } from '../../subsystems/disc/pattern';
import { bins } from './structure/azimuth';
import { carrier } from './structure/mixture';
import { ringWeights } from './structure/rings';
import { radialPair, modulation, column } from './structure/columns';
import { density } from './structure/layers';

export { bins } from './structure/azimuth';
export * from './structure/shielding';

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

export function armPatterns(ctx: GalaxyStructureContext) {
  const arms = Math.max(0, Math.min(ctx.params.arms, ctx.params.unrestricted ? Infinity : 8));
  if (Number.isInteger(arms)) return [{ ctx, weight: 1 }];
  const f = smoothstep01(0, 1, arms % 1);
  return [Math.floor(arms), Math.ceil(arms)].map((n, i) => ({
    ctx: discPattern({ ...ctx.params, arms: n }, true).ctx,
    weight: i ? f : 1 - f,
  }));
}

function mixedPattern(patterns: ReturnType<typeof armPatterns>, model: GalaxyPotential, g: GasProfiles, r: number,
  flow: BarFlow | null, catalogue: boolean, index: number) {
  const weights = catalogue ? accepted.ringWeights : ringWeights;
  const first = patterns[0]!;
  const base = weights(first.ctx, model, g, r, flow);
  if (patterns[1]) {
    const second = patterns[1];
    const other = weights(second.ctx, model, g, r, flow);
    for (const k of ['HI', 'H2', 'W', 'cold'] as const) for (let i = 0; i < bins; i++)
      base[k][i] = first.weight * base[k][i]! + second.weight * other[k][i]!;
  }
  const { HI, H2, W, cold } = base;
  if (catalogue) accepted.scatterRing(HI, H2, first.ctx.params.seed, index);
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

function discDustRatioBudget(g: GasProfiles, r: number, dust: number, catalogue: boolean) {
  const x = oh12(g, r);
  const prior = dustToGas(x, dust, catalogue ? undefined : birthGas(g, r)?.elements);
  // source: Draine+2007; Pilyugin & Thuan; Remy-Ruyer+2014
  const neutral = p.dgDraine * Math.min(p.dgLimit, Math.max(0, dust / p.dustRef)) * 10 ** (x - p.neutralOH);
  // Molecular gas is at least as depleted into grains as atomic gas
  // (Jenkins 2009 arXiv:0905.3173), so the enriched neutral law holds
  // whatever the molecular share. (Gating it by the atomic fraction gave a
  // molecular inner disc the lower H II-region law: D/G rose outwards.)
  const mix = smoothstep01(7.95, 8.13, x) * (1 - smoothstep01(.82, 1.20, r / g.r25));
  return prior + mix * (neutral - prior);
}

export function discDustRatio(g: GasProfiles, r: number, dust: number, catalogue = false) {
  const available = discDustRatioBudget(g, r, dust, catalogue);
  const sun = MILKY_WAY.r0Kpc;
  if (!g.ring || r <= sun) return available;
  // Zhang et al. 2026 §4.3, Fig. 7b (arXiv:2601.02724) measure a
  // 6.6 ± 0.3 kpc scale length in vertically integrated reddening out
  // to R=14 kpc. The outer HI maximum is not a second dust ring.
  const edge = Math.min(14, r);
  const gas = (radius: number) => g.sigmaHI(radius) + g.sigmaH2(radius);
  const column = discDustRatioBudget(g, sun, dust, catalogue) * gas(sun) * Math.exp((sun - edge) / 6.6);
  const budget = edge === r ? available : discDustRatioBudget(g, edge, dust, catalogue);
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
  const catalogue = isAccepted(ctx.params);
  const profile = catalogue ? catalogueParams : p;
  const { stars, mH2 } = g.masses;
  const ms = 10 ** (p.msSlope * Math.log10(stars) + p.msIntercept);
  const ep = profile.epFraction * Math.min(profile.msLimit, mH2 / g.masses.depletion / ms);
  const maxR = Math.max(12 * g.rd, g.rb + 10 * g.hOut);
  const edge = (i: number) => maxR * (i / bins) ** 1.5;
  const patterns = armPatterns(ctx);
  const bar = ctx.wBar ? barFlow(model, g, Math.max(ctx.params.barLen, p.barMinimum) * model.kpcPerUnit, ctx.params.bar) : null;
  const rings = Array.from({ length: bins }, (_, i) => {
    const lo = edge(i), hi = edge(i + 1), r = (lo + hi) / 2;
    const mass = (k: 'HI' | 'H2') => g.outside(k, lo) - (i === bins - 1 ? 0 : g.outside(k, hi));
    const dg = discDustRatio(g, r, ctx.params.dust, catalogue);
    return { index: i, lo, hi, r, dg, mHI: mass('HI'), mH2: mass('H2'), lift: 1, ...mixedPattern(patterns, model, g, r, bar, catalogue, i) };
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
  let equilibrium: ReturnType<typeof solveVertical> | undefined;
  // MW thick dust exponential, arXiv:2509.14669 §5, 152 ± 7 pc.
  // source: ESTIMATE, external-disc extraplanar prior
  const epHeight = g.ring ? .152 : profile.epHeight;
  return { rings, bar, maxR, ep, epHeight, dustMass, mH2, depletion: g.masses.depletion, profiles: g, kpcPerUnit: model.kpcPerUnit, shear: shearTable(model, maxR),
    get equilibrium() { return equilibrium ??= solveVertical(model, g); },
    get vertical() { return vertical ?? this.equilibrium; },
    set vertical(value: ReturnType<typeof solveVertical>) { vertical = value; },
  };
}

export type GasFieldTables = ReturnType<typeof buildTables>;

export class AnalyticDiscGas implements GasField {
  solarLayer?: Float32Array;
  referenceDensity = 0;
  ionised = { photons: 0, diffuse: 0, ha: 0, hb: 0, hydrogen: 0, mapped: 0, mappedStars: 0 };
  catalogue?: ReturnType<typeof import('../../subsystems/dust/gas').emitGasFieldDust>['diagnostics'];
  readonly tables: GasFieldTables;
  readonly kpcPerUnit: number;
  readonly frame: GalaxyStructureContext;

  constructor(readonly model: GalaxyPotential, g: GasProfiles, ctx: GalaxyStructureContext, saved?: GasFieldTables) {
    this.kpcPerUnit = model.kpcPerUnit;
    this.frame = { ...ctx, gas: null };
    Object.defineProperties(this, {
      catalogue: { enumerable: false, writable: true },
      frame: { enumerable: false },
      model: { enumerable: false },
    });
    this.tables = saved ? { ...saved, profiles: g, vertical: saved.equilibrium } : buildTables(model, g, ctx);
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
