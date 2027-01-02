import * as det from '../../../../../core/math/det';
import { solarLuminosityErgS } from '../../../../../core/physics/constants';
import type { Kiloparsecs, Gauss } from '../../laws/types';
import { SED_TABLE as sed } from '../../spectrum/emission/stellar-spectra';
import dustIr from '../data/light/dust-ir.json';
import { HA_E, LINE_UMS, lineShares, nebularContinuum, NEBULA_LOG_AGE } from '../../spectrum/emission/nebular';
import { populationLight, type PopulationLight } from '../../subsystems/stars/diffuse/mixture';
import { DIG_FRACTION } from '../dust/gas/grid/map-parts';
import { ringDust, sandwich } from '../dust-budget';
import { MILKY_WAY } from '../../catalogue/milky-way';
import type { ProceduralGalaxyParams } from '../../types';
import { buildGalaxyStructureContext } from '../../subsystems/galaxy-field';
import { stellarBudget } from '../galaxy-model';
import { alphaB } from '../../../../../core/physics/light/gas/recombination';
import { atomicColumn, molecularColumn } from '../gas/profiles';
import { ABSORBED_PER_SFR } from '../gas/light/ionisation';
import { SCENE_RD } from '../../../../../core/physics/dynamics/units';
import {
  bremsEmissivity, electronLIS, gevOfNu, inverseComptonEmissivity, pionEmissivity, synchrotronEmissivity,
} from '../../../../../core/physics/light/spectrum/cosmic-rays';
import { C, EV, H, KPC, MP, MSUN, PC, integrateLog, nuOfUm, umOfNu } from '../../../../../core/physics/light/spectrum/domain';
import { freeFreeEmissivity, freeFreeOpacity } from '../../../../../core/physics/light/gas/freefree';
import { CMB, DUST_BETA, dustOptics, gasCrossSection, photonPairOpacity, type PhotonField } from '../../../../../core/physics/light/spectrum/opacity';
import { HALO_GAS, XRB, dustTail, hotGasContinuum, spinningDust, xrayBinarySpectrum } from './sources';

export interface CosmicRayDisc {
  rScale: Kiloparsecs;
  rScaleOuter: number;
  halo: Kiloparsecs;
  rMax: Kiloparsecs;
  bRandom: Gauss; bRegular: Gauss; bR: Kiloparsecs; bZ: Kiloparsecs;
}
/**
 * Milky Way values. Field: random 5 uG with 30 kpc radial and 4 kpc vertical
 * scale, regular plus striated 3 uG with 1 kpc vertical scale in the disc
 * (Orlando & Strong 2013, arXiv:1309.2947). Halo 4 kpc is the middle model
 * of Strong et al. 2010, whose range is 2-10 kpc. The two radial scales are
 * assumptions, and the totals follow them: run both a flat outer disc and one
 * that keeps falling to see how much.
 */
export const MW_COSMIC_RAYS: CosmicRayDisc = { rScale: 6, rScaleOuter: Infinity, halo: 4, rMax: 20, bRandom: 5e-6, bRegular: 3e-6, bR: 30, bZ: 4 };

const R0 = MILKY_WAY.r0Kpc;
const L_SUN = solarLuminosityErgS;
const SOLAR_LNU = 4 * Math.PI * det.whole((10 * PC), 2) * 3.631e-20 * det.pow10((-0.4 * 4.65));
const lnUm = sed.scrubber.wavelength_um.map(det.log);
const lerpAt = (xs: number[], ys: ArrayLike<number>, x: number) => {
  let i = 1;
  while (i < xs.length - 1 && xs[i]! < x) i++;
  const f = (x - xs[i - 1]!) / (xs[i]! - xs[i - 1]!);
  return ys[i - 1]! + f * (ys[i]! - ys[i - 1]!);
};

type Table = readonly (readonly (readonly number[])[])[];
const placeIn = (xs: readonly number[], x: number): readonly [number, number] => {
  let i = 0;
  while (i < xs.length - 2 && xs[i + 1]! <= x) i++;
  return [i, Math.min(1, Math.max(0, (x - xs[i]!) / (xs[i + 1]! - xs[i]!)))];
};

const held = (logAge: number, logZ: number) => {
  const [a, f] = placeIn(sed.grids.log10_age_yr, logAge), [z, g] = placeIn(sed.grids.log10_z_solar, logZ);
  return [[z, a, (1 - g) * (1 - f)], [z, a + 1, (1 - g) * f], [z + 1, a, g * (1 - f)], [z + 1, a + 1, g * f]] as const;
};

function mixedRow(table: Table, rows: readonly PopulationLight[]): Float64Array {
  const share = new Map<readonly number[], number>(), out = new Float64Array(lnUm.length);
  for (const { lum1e6LsunR, logAge, logZ } of rows) for (const [z, a, w] of held(logAge, logZ)) {
    if (w > 0) share.set(table[z]![a]!, (share.get(table[z]![a]!) ?? 0) + 1e6 * lum1e6LsunR * w);
  }
  for (const [row, light] of share) for (let i = 0; i < out.length; i++) out[i]! += light * row[i]!;
  return out;
}

// source: Rayleigh–Jeans tail beyond 1 mm.
function lnuOf(row: ArrayLike<number>, nu: number) {
  const um = umOfNu(nu), last = sed.scrubber.wavelength_um.length - 1, um1 = sed.scrubber.wavelength_um[last]!;
  if (um < sed.scrubber.wavelength_um[0]!) return 0;
  return SOLAR_LNU * (um > um1 ? row[last]! * det.whole((um1 / um), 2) : lerpAt(lnUm, row, det.log(um)));
}

// source: star_cont of the table in erg/s/Hz, for a million suns in R of stars still in the gas they light
export function embeddedStars(): (nu: number) => number {
  const row = mixedRow(sed.scrubber.star_cont, [{ population: 5, lum1e6LsunR: 1, logAge: NEBULA_LOG_AGE, logZ: 0 }]);
  return nu => lnuOf(row, nu);
}

// source: OURS, a line as an even band, narrower than any window that asks for one
const LINE_LN = 2e-4;
export const LINE_NUS: readonly number[] = LINE_UMS.flatMap(um => [-.51, -.49, .49, .51].map(at => nuOfUm(um) * det.exp(at * LINE_LN)));

interface Line { readonly nu: number; readonly ergS: number }

function gasLines(light1e6LsunR: number): Line[] {
  const lines = new Map<number, number>();
  for (const [z, a, w] of held(NEBULA_LOG_AGE, 0)) for (const [um, share] of lineShares()[z]![a]!) {
    lines.set(um, (lines.get(um) ?? 0) + 1e6 * light1e6LsunR * w * share * HA_E[z]![a]!);
  }
  return [...lines].filter(([, e]) => e > 0).map(([um, e]) => ({ nu: nuOfUm(um), ergS: SOLAR_LNU * nuOfUm(um) * e }));
}

// source: DL07 with modified blackbody tail beyond 1 mm.
function dustLnu(nu: number, u: number) {
  const lu = Math.min(Math.max(det.log10(u), dustIr.log10U[0]!), 3);
  let i = 1;
  while (i < dustIr.log10U.length - 1 && dustIr.log10U[i]! < lu) i++;
  const f = (lu - dustIr.log10U[i - 1]!) / (dustIr.log10U[i]! - dustIr.log10U[i - 1]!);
  const q = dustIr.qPAH.indexOf(0.025), xs = dustIr.lambdaUm.map(det.log), um = umOfNu(nu);
  const t = dustIr.log10LnuPerP as number[][][];
  const at = (x: number) => det.pow10(((1 - f) * lerpAt(xs, t[i - 1]![q]!, x) + f * lerpAt(xs, t[i]![q]!, x)));
  if (um < dustIr.lambdaUm[0]!) return 0;
  if (um <= 1000) return at(det.log(um));
  return at(det.log(1000)) * dustTail(nu, nuOfUm(1000), 18 * det.pow10((lu / 5.7)), DUST_BETA);
}

export function slabEscape(tau: number) {
  if (tau < 1e-6) return 1;
  let s = 0;
  for (let i = 0; i < 24; i++) { const mu = (i + 0.5) / 24; s += mu * -det.expm1(-tau / mu); }
  return s / 24 / tau;
}
function haloEscape(tau: number) {
  if (tau < 1e-6) return 1;
  let s = 0;
  for (let i = 0; i < 24; i++) { const mu = (i + 0.5) / 24; s += 2 * mu * det.exp(-tau / mu); }
  return 0.5 + 0.5 * s / 24;
}

// source: OURS, between the far infrared and the far ultraviolet the light of cosmic rays bends so little that a tenth in ln nu is enough
const SMOOTH_FROM_HZ = 1e13, SMOOTH_TO_HZ = 1e16, SMOOTH_LN = .1;
function tabled(law: (nu: number) => number): (nu: number) => number {
  const kept = new Map<number, number>();
  const at = (i: number) => { let y = kept.get(i); if (y === undefined) kept.set(i, y = det.log(Math.max(law(det.exp(i * SMOOTH_LN)), 1e-300))); return y; };
  return nu => {
    if (nu < SMOOTH_FROM_HZ || nu > SMOOTH_TO_HZ) return law(nu);
    const x = det.log(nu) / SMOOTH_LN, i = Math.floor(x);
    return det.exp(at(i) + (x - i) * (at(i + 1) - at(i)));
  };
}
const FIELDS_GAUSS = [1, 2, 4, 6, 8, 11, 16].map(x => x * 1e-6), LN_GAUSS = FIELDS_GAUSS.map(det.log);
const SYNCHROTRON = FIELDS_GAUSS.map(b => tabled(nu => synchrotronEmissivity(nu, b, 0.01)));
const COMPTON = ([CMB, { name: 'starlight', T: 4500, u: 1 }, { name: 'dust', T: 25, u: 1 }] satisfies PhotonField[]).map(field => tabled(nu => inverseComptonEmissivity(nu, field)));

export const COMPONENTS = ['stars', 'dust', 'spinning', 'ionised', 'hot', 'synchrotron', 'compton', 'brems', 'pion', 'binaries'] as const;
export type Component = typeof COMPONENTS[number];
export interface GalaxySpectrum {
  nu: number[];
  power: Record<Component, number[]>;
  intrinsic: Record<Component, number[]>;
  budget: Record<string, number>;
}

export function galaxySpectrum(params: ProceduralGalaxyParams, nus: number[], cr = MW_COSMIC_RAYS,
  hot = (nu: number) => hotGasContinuum(nu, HALO_GAS.T)): GalaxySpectrum {
  const ctx = buildGalaxyStructureContext(params), gas = ctx.gas;
  const k = gas?.kpcPerUnit ?? params.kpcPerUnit ?? MILKY_WAY.thinDisc.scaleLengthKpc / SCENE_RD;
  const g = gas?.tables.profiles, rd = k * SCENE_RD;
  const nR = 48, rMax = Math.max(30, 10 * rd), dR = rMax / nR;
  const sfr = g && g.masses.depletion > 0 ? g.masses.mH2 / g.masses.depletion : 0;
  const dustOn = (params.dust ?? 1) > 0;
  const rings = Array.from({ length: nR }, (_, i) => {
    const r = (i + 0.5) * dR, area = 2 * Math.PI * r * dR * 1e6;
    const toH = MSUN / (PC * PC) / (1.36 * 1.00728 * MP);
    const hi = g ? atomicColumn(g, r) * toH : 0, h2 = g ? molecularColumn(g, r) * toH : 0;
    const ring = gas?.tables.rings.find(({ hi: outer }) => r < outer), dust = gas && ring && dustOn ? ringDust(gas.tables, ring) : { tau: 0, zeta: 1 };
    return { r, area, cm2: area * (PC * PC), tau: dust.tau, zeta: dust.zeta, hi, h2, cr: det.exp(r < R0 ? (R0 - Math.max(r, 4)) / cr.rScale : (R0 - r) / cr.rScaleOuter),
      star: det.exp(-r / rd) * area, young: g ? molecularColumn(g, r) * area : 0 };
  });
  const sum = (f: (q: typeof rings[number]) => number) => rings.reduce((s, q) => s + f(q), 0);
  const starTotal = sum((q) => q.star), youngTotal = sum((q) => q.young);
  const youngShare = (q: typeof rings[number]) => youngTotal > 0 ? q.young / youngTotal : 0;

  const b = stellarBudget(params), { stars, ionised1e6LsunR } = populationLight(ctx, true), isYoung = ({ population }: PopulationLight) => population === 5 || population === 7;
  const oldRow = mixedRow(sed.scrubber.star_cont, stars.filter(row => !isYoung(row))), youngRow = mixedRow(sed.scrubber.star_cont, stars.filter(isYoung));
  const old = (nu: number) => lnuOf(oldRow, nu), young = (nu: number) => lnuOf(youngRow, nu);
  const gasLight = ionised1e6LsunR / DIG_FRACTION, gasRow = mixedRow(nebularContinuum(), [{ population: 5, lum1e6LsunR: gasLight, logAge: NEBULA_LOG_AGE, logZ: 0 }]), lines = gasLines(gasLight);
  const lineLnu = (nu: number) => lines.reduce((sum, line) => sum + (Math.abs(det.log(nu / line.nu)) < LINE_LN / 2 ? line.ergS / LINE_LN / nu : 0), 0);

  const absTau = (nu: number, tau: number) => { const d = dustOptics(nu); return tau * d.k * Math.sqrt((1 - d.albedo) * (1 - d.albedo * d.g)); };
  const grid = Array.from({ length: 90 }, (_, i) => nuOfUm(0.0913 * det.pow((30 / 0.0913), (i / 89))));
  const dLn = det.log(grid[0]! / grid[1]!);
  const oldGrid = grid.map(old), youngGrid = grid.map(young);
  const heated = rings.map((q) => {
    let p = 0;
    grid.forEach((nu, i) => {
      const tau = absTau(nu, q.tau);
      p += dLn * nu * (oldGrid[i]! * q.star / starTotal * (1 - sandwich(tau, q.zeta)) + youngGrid[i]! * youngShare(q) * (1 - slabEscape(tau)));
    });
    // source: DL07 (4.47e-24 erg/s at U=1; tau_V/N_H = 4.9e-22 cm^2)
    return { p, u: q.tau > 0 ? p / (q.tau / 4.9e-22 * q.cm2) / 4.47e-24 : 1 };
  });
  const absorbed = heated.reduce((s, h) => s + h.p, 0);

  const Te = 8000, q0 = sfr * ABSORBED_PER_SFR;
  const emTotal = q0 / alphaB(Te);
  const emColumn = (q: typeof rings[number]) => emTotal * youngShare(q) / q.cm2;

  const hotEm = 2 * HALO_GAS.em * PC * Math.PI * det.whole((10 * KPC), 2);

  const lum = { star: integrateLog(old, 3e13, 3e15) + integrateLog(young, 3e13, 3.2e15), dust: absorbed };
  const field = (r: number, z: number, w: number[]) => {
    let s = 0;
    rings.forEach((q, i) => { for (let j = 0; j < 8; j++) {
      const c = det.cos(2 * Math.PI * (j + 0.5) / 8);
      s += w[i]! / 8 / (r * r + q.r * q.r - 2 * r * q.r * c + z * z + 0.09);
    } });
    return s / (4 * Math.PI * C * KPC * KPC);
  };
  const wStar = rings.map((q) => lum.star * q.star / starTotal), wDust = heated.map((h) => h.p);
  let vCmb = 0, vStar = 0, vDust = 0;
  const sync: { b: number; v: number; tau: number }[] = [];
  const nZ = 10, dZ = cr.halo / nZ;
  for (const [i, q] of rings.entries()) if (q.r < cr.rMax) for (let j = 0; j < nZ; j++) {
    const z = (j + 0.5) * dZ, v = 2 * q.cm2 * dZ * KPC * q.cr * (1 - z / cr.halo);
    const br = cr.bRandom * det.exp(-(q.r - R0) / cr.bR - z / cr.bZ), bg = cr.bRegular * det.exp(-(q.r - R0) / cr.bR - z);
    vCmb += v; vStar += v * field(q.r, z, wStar); vDust += v * field(q.r, z, wDust);
    sync.push({ b: det.hypot(br, bg), v, tau: i });
  }
  const nH = sum((q) => (q.hi + q.h2) * q.cm2), nCr = sum((q) => q.r < cr.rMax ? (q.hi + q.h2) * q.cm2 * q.cr : 0);

  const power = {} as Record<Component, number[]>, intrinsic = {} as Record<Component, number[]>;
  for (const c of COMPONENTS) { power[c] = []; intrinsic[c] = []; }
  const lmxb = XRB.perMsun * b.stellarMass, hmxb = XRB.perSfr * sfr;
  for (const nu of nus) {
    const e = gevOfNu(nu), tau = rings.map((q) => {
      const gasTau = q.hi * gasCrossSection(nu, { h2: 0, hii: 0, oh: 8.69 }).total + q.h2 * gasCrossSection(nu, { h2: 1, hii: 0, oh: 8.69 }).total;
      return { dust: absTau(nu, q.tau), gas: gasTau, ff: emColumn(q) * freeFreeOpacity(nu, Te) };
    });
    const vac = det.exp(-10 * KPC * photonPairOpacity(nu, CMB));
    const add = (c: Component, lnu: (i: number) => number, esc: (i: number) => number) => {
      let a = 0, t = 0;
      for (let i = 0; i < nR; i++) { const l = lnu(i); a += l; t += l * esc(i); }
      const k = power[c].length - 1;
      intrinsic[c][k]! += nu * a; power[c][k]! += nu * t * vac;
    };
    const put = (c: Component, lnu: (i: number) => number, esc: (i: number) => number) => { intrinsic[c].push(0); power[c].push(0); add(c, lnu, esc); };
    const slab = (i: number) => slabEscape(tau[i]!.dust + tau[i]!.gas + tau[i]!.ff);
    const lo = old(nu), ly = young(nu);
    put('stars', (i) => lo * rings[i]!.star / starTotal, (i) => sandwich(tau[i]!.dust + tau[i]!.gas + tau[i]!.ff, rings[i]!.zeta));
    add('stars', (i) => ly * youngShare(rings[i]!), slab);
    put('dust', (i) => heated[i]!.p * dustLnu(nu, Math.max(heated[i]!.u, 0.1)), slab);
    put('spinning', (i) => 4 * Math.PI * (nu < 3e12 && nu > 1e8 ? spinningDust(nu) : 0) * rings[i]!.tau * rings[i]!.cm2, slab);
    const glow = Math.max(0, lnuOf(gasRow, nu)) + lineLnu(nu);
    put('ionised', (i) => freeFreeEmissivity(nu, Te) * emColumn(rings[i]!) * rings[i]!.cm2 + glow * youngShare(rings[i]!), slab);
    put('hot', (i) => i ? 0 : hot(nu) * hotEm, () => 1);
    const syn = new Float64Array(nR);
    if (nu < 1e19) {
      const js = SYNCHROTRON.map(law => det.log(Math.max(law(nu), 1e-300)));
      for (const s of sync) syn[s.tau]! += s.v * det.exp(lerpAt(LN_GAUSS, js, det.log(s.b)));
    }
    put('synchrotron', (i) => syn[i]!, (i) => haloEscape(tau[i]!.gas + tau[i]!.dust + tau[i]!.ff));
    const ic = nu < 1e15 ? 0 : COMPTON[0]!(nu) * vCmb + COMPTON[1]!(nu) * vStar + COMPTON[2]!(nu) * vDust;
    put('compton', (i) => i ? 0 : ic, () => sum((q) => q.area * haloEscape(tau[Math.floor(q.r / dR)]!.gas)) / sum((q) => q.area));
    const perAtom = (i: number) => (rings[i]!.r < cr.rMax ? (rings[i]!.hi + rings[i]!.h2) * rings[i]!.cm2 * rings[i]!.cr : 0) * 4 * Math.PI * H * e;
    put('brems', (i) => e > 1e-4 ? perAtom(i) * bremsEmissivity(e) : 0, slab);
    put('pion', (i) => e > 1e-3 && e < 1e10 ? perAtom(i) * pionEmissivity(e) : 0, slab);
    put('binaries', (i) => xrayBinarySpectrum(nu, 'lmxb', lmxb) * rings[i]!.star / starTotal + xrayBinarySpectrum(nu, 'hmxb', hmxb) * youngShare(rings[i]!), slab);
  }
  return { nu: nus, power, intrinsic, budget: {
    sfr, ionisingPhotons: q0, absorbedErgS: absorbed, starErgS: lum.star, hydrogenAtoms: nH, hydrogenTimesCr: nCr,
    h2Atoms: sum((q) => q.h2 * q.cm2), dustTauCm2: sum((q) => q.tau * q.cm2), kpcPerUnit: k,
    fieldStarEvCm3: field(R0, 0, wStar) / EV, fieldDustEvCm3: field(R0, 0, wDust) / EV,
    electronAt1GeV: electronLIS(1), lSun: L_SUN,
  } };
}

export function bandPower(s: GalaxySpectrum, comps: readonly Component[], lo: number, hi: number, which: 'power' | 'intrinsic' = 'power') {
  let t = 0;
  for (let i = 1; i < s.nu.length; i++) {
    const a = Math.max(s.nu[i - 1]!, lo), b = Math.min(s.nu[i]!, hi);
    if (b <= a) continue;
    const at = (x: number) => { const f = det.log(x / s.nu[i - 1]!) / det.log(s.nu[i]! / s.nu[i - 1]!); return comps.reduce((q, c) => q + (1 - f) * s[which][c][i - 1]! + f * s[which][c][i]!, 0); };
    t += (at(a) + at(b)) / 2 * det.log(b / a);
  }
  return t;
}
