import sed from '../../../../generated/default_sed_v2.json';
import dustIr from '../data/light/dust-ir.json';
import { MILKY_WAY } from '../../catalogue/milky-way';
import type { ProceduralGalaxyParams } from '../../types';
import { buildGalaxyStructureContext } from '../../subsystems/galaxy-field';
import { stellarBudget } from '../galaxy-model';
import { alphaB } from '../gas/light/lines';
import { atomicColumn, molecularColumn } from '../gas/profiles';
import { ABSORBED_PER_SFR } from '../gas/light/ionisation';
import { SCENE_RD } from '../../../../core/math/dynamics-units';
import {
  bremsEmissivity, electronLIS, gevOfNu, inverseComptonEmissivity, pionEmissivity, synchrotronEmissivity,
} from './cosmic-rays';
import { C, EV, H, KPC, MP, MSUN, PC, integrateLog, nuOfUm, umOfNu } from '../../../../core/light/spectrum-domain';
import { freeFreeEmissivity, freeFreeOpacity } from './freefree';
import { CMB, DUST_BETA, dustOptics, gasCrossSection, photonPairOpacity, type PhotonField } from './opacity';
import { HALO_GAS, XRB, dustTail, hotGasContinuum, spinningDust, xrayBinarySpectrum } from './sources';

// The integrated spectrum of a galaxy from 100 kHz radio to 1e18 eV, on the
// CPU: a check on the emission and absorption functions, not a renderer. The
// gas and stars are the scene's own (gas field, stellar budget); the cosmic
// rays, field and hot gas, which the scene does not hold yet, are the
// parameters below. The disc is azimuthally averaged and each annulus is a
// slab, so this gives totals to tens of per cent, not a picture.

export interface CosmicRayDisc {
  /** e-fold of the cosmic-ray density between 4 kpc and the Sun, kpc; flat inside 4 kpc. */
  rScale: number;
  /** The same outside the Sun. Infinity is flat out to rMax. */
  rScaleOuter: number;
  /** Half-height of the halo the particles fill, kpc; density falls linearly to zero there. */
  halo: number;
  /** Radius at which the halo ends, kpc. */
  rMax: number;
  /** Local random and regular field, gauss, and their scale lengths, kpc. */
  bRandom: number; bRegular: number; bR: number; bZ: number;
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
const L_SUN = 3.828e33;
/** L_nu of one solar r-band luminosity in the SED table's flux unit. */
const SOLAR_LNU = 4 * Math.PI * (10 * PC) ** 2 * 3.631e-20 * 10 ** (-0.4 * 4.65);
const Z_SUN = sed.grids.log10_z_solar.indexOf(0);
const lnUm = sed.scrubber.wavelength_um.map(Math.log);
const lerpAt = (xs: number[], ys: number[], x: number) => {
  let i = 1;
  while (i < xs.length - 1 && xs[i]! < x) i++;
  const f = (x - xs[i - 1]!) / (xs[i]! - xs[i - 1]!);
  return ys[i - 1]! + f * (ys[i]! - ys[i - 1]!);
};

/** L_nu per solar r luminosity of a population of age index ia; Rayleigh-Jeans past 1 mm, zero below the table. */
function stellarLnu(nu: number, ia: number) {
  const um = umOfNu(nu), row = sed.scrubber.star_cont[Z_SUN]![ia]!;
  const last = sed.scrubber.wavelength_um.length - 1, um1 = sed.scrubber.wavelength_um[last]!;
  if (um < sed.scrubber.wavelength_um[0]!) return 0;
  return SOLAR_LNU * (um > um1 ? row[last]! * (um1 / um) ** 2 : lerpAt(lnUm, row, Math.log(um)));
}

/** DL07 emission per unit absorbed power, Hz^-1, at heating U; a modified blackbody past 1 mm. */
function dustLnu(nu: number, u: number) {
  const lu = Math.min(Math.max(Math.log10(u), dustIr.log10U[0]!), 3);
  let i = 1;
  while (i < dustIr.log10U.length - 1 && dustIr.log10U[i]! < lu) i++;
  const f = (lu - dustIr.log10U[i - 1]!) / (dustIr.log10U[i]! - dustIr.log10U[i - 1]!);
  const q = dustIr.qPAH.indexOf(0.025), xs = dustIr.lambdaUm.map(Math.log), um = umOfNu(nu);
  const t = dustIr.log10LnuPerP as number[][][];
  const at = (x: number) => 10 ** ((1 - f) * lerpAt(xs, t[i - 1]![q]!, x) + f * lerpAt(xs, t[i]![q]!, x));
  if (um < dustIr.lambdaUm[0]!) return 0;
  if (um <= 1000) return at(Math.log(um));
  return at(Math.log(1000)) * dustTail(nu, nuOfUm(1000), 18 * 10 ** (lu / 5.7), DUST_BETA);
}

/** Escaping fraction of light made uniformly in a slab of face-on depth tau (both faces). */
export function slabEscape(tau: number) {
  if (tau < 1e-6) return 1;
  let s = 0;
  for (let i = 0; i < 24; i++) { const mu = (i + 0.5) / 24; s += mu * -Math.expm1(-tau / mu); }
  return s / 24 / tau;
}
/** Transmission of a slab to light from an isotropic halo, half of which lies behind it. */
function haloEscape(tau: number) {
  if (tau < 1e-6) return 1;
  let s = 0;
  for (let i = 0; i < 24; i++) { const mu = (i + 0.5) / 24; s += 2 * mu * Math.exp(-tau / mu); }
  return 0.5 + 0.5 * s / 24;
}

export const COMPONENTS = ['stars', 'dust', 'spinning', 'ionised', 'hot', 'synchrotron', 'compton', 'brems', 'pion', 'binaries'] as const;
export type Component = typeof COMPONENTS[number];
export interface GalaxySpectrum {
  nu: number[];
  /** nu L_nu that leaves the galaxy, erg/s, per component. */
  power: Record<Component, number[]>;
  /** The same before absorption inside it. */
  intrinsic: Record<Component, number[]>;
  budget: Record<string, number>;
}

export function galaxySpectrum(params: ProceduralGalaxyParams, nus: number[], cr = MW_COSMIC_RAYS,
  /** 4 pi j_nu / (n_e n_H) of the hot gas: continuum alone unless an ElementEmissivity is given. */
  hot = (nu: number) => hotGasContinuum(nu, HALO_GAS.T)): GalaxySpectrum {
  const ctx = buildGalaxyStructureContext(params), gas = ctx.gas;
  const k = gas?.kpcPerUnit ?? params.kpcPerUnit ?? MILKY_WAY.thinDisc.scaleLengthKpc / SCENE_RD;
  const g = gas?.tables.profiles, rd = k * SCENE_RD;
  const nR = 48, rMax = Math.max(30, 10 * rd), dR = rMax / nR;
  const sfr = g && g.masses.depletion > 0 ? g.masses.mH2 / g.masses.depletion : 0;
  const dustOn = (params.dust ?? 1) > 0;
  const rings = Array.from({ length: nR }, (_, i) => {
    const r = (i + 0.5) * dR, area = 2 * Math.PI * r * dR * 1e6;   // pc^2
    let tau = 0;
    if (gas && dustOn) for (let j = 0; j < 16; j++) tau += gas.tauFaceOn(r, 2 * Math.PI * (j + 0.5) / 16) / 16;
    const toH = MSUN / PC ** 2 / (1.36 * 1.00728 * MP);
    const hi = g ? atomicColumn(g, r) * toH : 0, h2 = g ? molecularColumn(g, r) * toH : 0;
    return { r, area, cm2: area * PC ** 2, tau, hi, h2, cr: Math.exp(r < R0 ? (R0 - Math.max(r, 4)) / cr.rScale : (R0 - r) / cr.rScaleOuter),
      star: Math.exp(-r / rd) * area, young: g ? molecularColumn(g, r) * area : 0 };
  });
  const sum = (f: (q: typeof rings[number]) => number) => rings.reduce((s, q) => s + f(q), 0);
  const starTotal = sum((q) => q.star), youngTotal = sum((q) => q.young);
  const youngShare = (q: typeof rings[number]) => youngTotal > 0 ? q.young / youngTotal : 0;

  // Stars: the scene's old and disc light, and its star-formation rate
  // continued at the present value over the last 126 Myr.
  const b = stellarBudget(params), lr = params.intrinsicLum1e6LsunR * 1e6;
  const ages = sed.grids.log10_age_yr, ml = sed.grids.mass_to_light_r_solar[Z_SUN]!, last = ages.indexOf(8.1);
  const old = (nu: number) => lr * (b.bulgeLight * stellarLnu(nu, ages.indexOf(10)) +
    (1 - b.bulgeLight - b.recentLight) * stellarLnu(nu, ages.indexOf(9.7)));
  const young = (nu: number) => {
    let s = 0;
    for (let i = 0; i <= last; i++) {
      const lo = i ? 10 ** ((ages[i - 1]! + ages[i]!) / 2) : 0, hi = i < last ? 10 ** ((ages[i]! + ages[i + 1]!) / 2) : 10 ** 8.1;
      s += sfr * (hi - lo) / ml[i]! * stellarLnu(nu, i);
    }
    return s;
  };

  // Dust: what each annulus absorbs, it re-emits.
  const absTau = (nu: number, tau: number) => { const d = dustOptics(nu); return tau * d.k * Math.sqrt((1 - d.albedo) * (1 - d.albedo * d.g)); };
  const grid = Array.from({ length: 90 }, (_, i) => nuOfUm(0.0913 * (30 / 0.0913) ** (i / 89)));
  const dLn = Math.log(grid[0]! / grid[1]!);
  const oldGrid = grid.map(old), youngGrid = grid.map(young);
  const heated = rings.map((q) => {
    let p = 0;
    grid.forEach((nu, i) => {
      p += dLn * nu * (oldGrid[i]! * q.star / starTotal + youngGrid[i]! * youngShare(q)) * (1 - slabEscape(absTau(nu, q.tau)));
    });
    // Heating per hydrogen of the dust (tau_V / N_H = 4.9e-22 cm^2) over DL07's 4.47e-24 erg/s at U = 1.
    return { p, u: q.tau > 0 ? p / (q.tau / 4.9e-22 * q.cm2) / 4.47e-24 : 1 };
  });
  const absorbed = heated.reduce((s, h) => s + h.p, 0);

  // Ionised gas: the photons the scene's gas takes up.
  const Te = 8000, q0 = sfr * ABSORBED_PER_SFR;
  const emTotal = q0 / alphaB(Te);   // int n_e n_i dV
  const emColumn = (q: typeof rings[number]) => emTotal * youngShare(q) / q.cm2;

  // Hot gas: a layer of the local emission measure over the disc's inner 10 kpc (both faces).
  const hotEm = 2 * HALO_GAS.em * PC * Math.PI * (10 * KPC) ** 2;

  // Cosmic rays: volume integrals of the density, field energy and radiation.
  const lum = { star: integrateLog(old, 3e13, 3e15) + integrateLog(young, 3e13, 3.2e15), dust: absorbed };
  const field = (r: number, z: number, w: number[]) => {
    let s = 0;
    rings.forEach((q, i) => { for (let j = 0; j < 8; j++) {
      const c = Math.cos(2 * Math.PI * (j + 0.5) / 8);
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
    const br = cr.bRandom * Math.exp(-(q.r - R0) / cr.bR - z / cr.bZ), bg = cr.bRegular * Math.exp(-(q.r - R0) / cr.bR - z);
    vCmb += v; vStar += v * field(q.r, z, wStar); vDust += v * field(q.r, z, wDust);
    sync.push({ b: Math.hypot(br, bg), v, tau: i });
  }
  const starField: PhotonField = { name: 'starlight', T: 4500, u: 1 }, dustField: PhotonField = { name: 'dust', T: 25, u: 1 };
  const nH = sum((q) => (q.hi + q.h2) * q.cm2), nCr = sum((q) => q.r < cr.rMax ? (q.hi + q.h2) * q.cm2 * q.cr : 0);

  const power = {} as Record<Component, number[]>, intrinsic = {} as Record<Component, number[]>;
  for (const c of COMPONENTS) { power[c] = []; intrinsic[c] = []; }
  const lmxb = XRB.perMsun * b.stellarMass, hmxb = XRB.perSfr * sfr;
  for (const nu of nus) {
    const e = gevOfNu(nu), tau = rings.map((q) => {
      const gasTau = q.hi * gasCrossSection(nu, { h2: 0, hii: 0, oh: 8.69 }).total + q.h2 * gasCrossSection(nu, { h2: 1, hii: 0, oh: 8.69 }).total;
      return { dust: absTau(nu, q.tau), gas: gasTau, ff: emColumn(q) * freeFreeOpacity(nu, Te) };
    });
    // Path through the galaxy against pairs on the CMB, about 10 kpc.
    const vac = Math.exp(-10 * KPC * photonPairOpacity(nu, CMB));
    const put = (c: Component, lnu: (i: number) => number, esc: (i: number) => number) => {
      let a = 0, t = 0;
      for (let i = 0; i < nR; i++) { const l = lnu(i); a += l; t += l * esc(i); }
      intrinsic[c].push(nu * a); power[c].push(nu * t * vac);
    };
    const slab = (i: number) => slabEscape(tau[i]!.dust + tau[i]!.gas + tau[i]!.ff);
    const lo = old(nu), ly = young(nu);
    put('stars', (i) => lo * rings[i]!.star / starTotal + ly * youngShare(rings[i]!), slab);
    put('dust', (i) => heated[i]!.p * dustLnu(nu, Math.max(heated[i]!.u, 0.1)), slab);
    put('spinning', (i) => 4 * Math.PI * (nu < 3e12 && nu > 1e8 ? spinningDust(nu) : 0) * rings[i]!.tau * rings[i]!.cm2, slab);
    put('ionised', (i) => freeFreeEmissivity(nu, Te) * emColumn(rings[i]!) * rings[i]!.cm2, slab);
    put('hot', (i) => i ? 0 : hot(nu) * hotEm, () => 1);
    const syn = new Float64Array(nR);
    if (nu < 1e19) {
      // Emissivity on a small grid of field strength, then summed over the halo.
      const bs = [1, 2, 4, 6, 8, 11, 16].map((x) => x * 1e-6), js = bs.map((x) => Math.log(Math.max(synchrotronEmissivity(nu, x, 0.01), 1e-300)));
      const lb = bs.map(Math.log);
      for (const s of sync) syn[s.tau]! += s.v * Math.exp(lerpAt(lb, js, Math.log(s.b)));
    }
    put('synchrotron', (i) => syn[i]!, (i) => haloEscape(tau[i]!.gas + tau[i]!.dust + tau[i]!.ff));
    const ic = nu < 1e15 ? 0 : inverseComptonEmissivity(nu, CMB) * vCmb + inverseComptonEmissivity(nu, starField) * vStar + inverseComptonEmissivity(nu, dustField) * vDust;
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

/** int L_nu d nu of components between two frequencies, on the spectrum's own (log) grid. */
export function bandPower(s: GalaxySpectrum, comps: readonly Component[], lo: number, hi: number, which: 'power' | 'intrinsic' = 'power') {
  let t = 0;
  for (let i = 1; i < s.nu.length; i++) {
    const a = Math.max(s.nu[i - 1]!, lo), b = Math.min(s.nu[i]!, hi);
    if (b <= a) continue;
    const at = (x: number) => { const f = Math.log(x / s.nu[i - 1]!) / Math.log(s.nu[i]! / s.nu[i - 1]!); return comps.reduce((q, c) => q + (1 - f) * s[which][c][i - 1]! + f * s[which][c][i]!, 0); };
    t += (at(a) + at(b)) / 2 * Math.log(b / a);
  }
  return t;
}
