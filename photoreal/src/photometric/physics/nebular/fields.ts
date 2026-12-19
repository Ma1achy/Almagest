import grid from '../data/nebular-lines.json';
import sedTable from '../../default_sed_v2.json';
import dustIr from '../data/dust-ir.json';
import { ELEMENTS, MASS, composition, depletionStrength, type Element } from '../abundances';
import { alphaB, bandMean, caseBPerPhoton, lineFilterWeight } from '../gas/lines';
import { continuumOverHa, electronTemperature, nebularLines, nebularRestUm, stromgrenLogU } from '../gas/nebula';

// Field contracts for the brick volume (BRICKS.md sections 4-5, 7): the
// shared composition and the nebular state as functions of position-local
// physical state, evaluated by the fill kernels and by `vt_emit3` through
// `neb_emit3`, with these TypeScript twins (shaders/photometric/volume/
// neb-fields.wgsl holds the same arithmetic). Nothing here is band- or
// display-dependent except `nebBandTable`, which is rebuilt per frame band
// set like the stellar `vt_ssp` table.
//
// The voxel stores total 12 + log(O/H) on the renderer's scale (oh12) and
// the phase densities; the gas phase, the dust and the nebular spectrum all
// follow from those. (A stored gas-phase O/H would fold one phase mix into
// the voxel and lose the total the stars and the nebular grid are indexed by.)

/** Composition table axes: total 12 + log(O/H) rows, Jenkins F* columns. */
export const COMP_OH0 = 7.0, COMP_DOH = 0.05, COMP_NOH = 49, COMP_NF = 21;

/**
 * Per (O/H, F*) cell at [alpha/Fe] = 0: x gas-phase 12 + log(O/H); y, z, w
 * log10 of the dust/gas mass in carbon grains, in silicate grains without
 * their Fe, and in Fe. [alpha/Fe] scales total Fe and nothing else, and the
 * condensed fraction does not depend on the total, so the Fe part scales by
 * 10^-[alpha/Fe] exactly (`compDust`): alpha/Fe from the chemistry module
 * needs no table axis. Row-major in O/H, F* fastest; bilinear in both.
 */
export function compositionTable() {
  const out = new Float32Array(COMP_NOH * COMP_NF * 4);
  for (let i = 0; i < COMP_NOH; i++) for (let j = 0; j < COMP_NF; j++) {
    const oh = COMP_OH0 + i * COMP_DOH, fStar = j / (COMP_NF - 1);
    // depletionStrength maps n_H to F*; invert so the table is indexed by F* itself.
    const c = composition(oh, 'cold', 10 ** ((fStar - 0.772) / 0.461), 0);
    const perDust = c.dustToGas / ELEMENTS.reduce((d, el) => d + c.solid[el] * MASS[el], 0);
    const part = (els: readonly Element[]) => Math.log10(Math.max(els.reduce((d, el) => d + c.solid[el] * MASS[el], 0) * perDust, 1e-30));
    out.set([12 + Math.log10(c.gas.O), part(['C']), part(ELEMENTS.filter((el) => el !== 'C' && el !== 'Fe')), part(['Fe'])],
      (i * COMP_NF + j) * 4);
  }
  return out;
}

/** Dust/gas mass and the silicate mass fraction at (O/H, F*, [alpha/Fe]), as `comp_dust`. */
export function compDust(table: Float32Array, oh: number, fStar: number, alphaFe: number) {
  const [, c, sil, fe] = compSample(table, oh, fStar);
  const carbon = 10 ** c, silicate = 10 ** sil + 10 ** (fe - alphaFe);
  return { dustToGas: carbon + silicate, silicate: silicate / (carbon + silicate) };
}

/**
 * Representative n_H (cm^-3) of each sheet phase for the depletion strength
 * (Jenkins 2009 Eq. 10 reads the sightline-mean density): molecular 300,
 * cold neutral 30, warm neutral 0.5 (Wolfire et al. 2003), lifted / eDIG
 * 0.05. Ionised gas uses F* = 0.5 (abundances.ts depletionStrength).
 */
export const PHASE_NH = [300, 30, 0.5, 0.05] as const;

export function phaseFStar() {
  return PHASE_NH.map((n) => depletionStrength('cold', n)) as unknown as [number, number, number, number];
}

/** Bilinear composition lookup, as `comp_sample` in WGSL. */
export function compSample(table: Float32Array, oh: number, fStar: number): [number, number, number, number] {
  const x = Math.min(Math.max((oh - COMP_OH0) / COMP_DOH, 0), COMP_NOH - 1);
  const y = Math.min(Math.max(fStar, 0), 1) * (COMP_NF - 1);
  const i0 = Math.min(Math.floor(x), COMP_NOH - 2), j0 = Math.min(Math.floor(y), COMP_NF - 2);
  const fx = x - i0, fy = y - j0;
  const at = (i: number, j: number, k: number) => table[(i * COMP_NF + j) * 4 + k]!;
  return [0, 1, 2, 3].map((k) =>
    (1 - fx) * ((1 - fy) * at(i0, j0, k) + fy * at(i0, j0 + 1, k)) + fx * ((1 - fy) * at(i0 + 1, j0, k) + fy * at(i0 + 1, j0 + 1, k))) as [number, number, number, number];
}

/**
 * Gas-phase 12 + log(O/H), mass-weighted over the sheet phases (rho: H2,
 * cold, warm, lifted gas densities in any common unit) and the ionised
 * fraction x_ion, for the fill's C2 diagnostics and the nebular T_e.
 */
export function gasPhaseOH(table: Float32Array, oh: number, rho: [number, number, number, number], xIon: number) {
  const f = phaseFStar();
  let num = 0, den = 0;
  for (let p = 0; p < 4; p++) {
    num += rho[p]! * 10 ** (compSample(table, oh, f[p]!)[0] - 12);
    den += rho[p]!;
  }
  const neutral = den > 0 ? num / den : 10 ** (compSample(table, oh, f[2]!)[0] - 12);
  const ionised = 10 ** (compSample(table, oh, 0.5)[0] - 12);
  return 12 + Math.log10((1 - xIon) * neutral + xIon * ionised);
}

// ---------------------------------------------------------------- nebular

/** Nebular band table axes: the Byler et al. (2017) grid's own nodes. */
export const NEB_LOG_Z = grid.log10ZSolar;
export const NEB_LOG_AGE = grid.ageYr.map(Math.log10);
export const NEB_LOG_U = grid.log10U;
const GRID_SOLAR_OH = 8.69;

/**
 * DIG state priors: leaked, hardened radiation from OB associations at
 * log U ~ -3.8 (observed [SII]/Hα 0.3-0.6 in the Reynolds layer, Haffner
 * et al. 2009), a 5 Myr population. Priors on the diffuse gas, not fits.
 */
export const DIG_LOG_U = -3.8, DIG_AGE_YR = 5e6;

export interface NebFrame {
  /** log U and age (yr) of the unresolved H II remainder (smooth j_rec channel). */
  hiiLogU: number; hiiAgeYr: number;
  digLogU: number; digAgeYr: number;
  /** Band units per (10^41 erg s^-1 of Hα) x (band-mean f_nu per Hz per unit Hα). */
  scale: number;
}

/** Q-weighted mean log U of a set of regions (Q s^-1, n_e cm^-3): the smooth remainder's state. */
export function meanLogU(regions: { q: number; neCm3: number }[]) {
  let s = 0, w = 0;
  for (const r of regions) if (r.q > 0) { s += r.q * stromgrenLogU(r.q, r.neCm3); w += r.q; }
  return w > 0 ? s / w : stromgrenLogU(1e50, 10);
}

/**
 * Per-frame nebular band table: [Z][age][U] vec4, xyz the band-mean f_nu
 * (per Hz) of all lines plus the nebular continuum per unit Hα luminosity in
 * the three frame bands, w Hα erg per absorbed ionising photon at the cell's
 * T_e. Lines sit at the frame redshift (no line-of-sight velocity yet).
 */
export function nebBandTable(bandIds: readonly [string, string, string], redshiftZ = 0) {
  const nz = NEB_LOG_Z.length, na = NEB_LOG_AGE.length, nu = NEB_LOG_U.length;
  const out = new Float32Array(nz * na * nu * 4);
  const lam = sedTable.scrubber.wavelength_um;
  const lnLam = lam.map(Math.log);
  for (let i = 0; i < nz; i++) for (let j = 0; j < na; j++) {
    const oh = GRID_SOLAR_OH + NEB_LOG_Z[i]!, age = 10 ** NEB_LOG_AGE[j]!;
    const cont = continuumOverHa(oh, age);
    const contAt = (um: number) => {
      const x = Math.log(um);
      let k = 1;
      while (k < lnLam.length - 1 && lnLam[k]! < x) k++;
      const f = Math.min(Math.max((x - lnLam[k - 1]!) / (lnLam[k]! - lnLam[k - 1]!), 0), 1);
      return Math.exp((1 - f) * Math.log(Math.max(cont[k - 1]!, 1e-300)) + f * Math.log(Math.max(cont[k]!, 1e-300)));
    };
    const contBands = bandIds.map((b) => bandMean(b, contAt, redshiftZ));
    for (let k = 0; k < nu; k++) {
      const l = nebularLines({ q: 1, log10U: NEB_LOG_U[k]!, oh, ageYr: age, neCm3: 100 });
      const o = ((i * na + j) * nu + k) * 4;
      bandIds.forEach((b, c) => {
        let s = 0;
        for (const [name, lum] of Object.entries(l)) {
          const um = nebularRestUm(name as never);
          s += lum * um * 1e-4 / 2.99792458e10 * lineFilterWeight(b, um, redshiftZ);
        }
        out[o + c] = s / l.Ha + contBands[c]!;
      });
      out[o + 3] = l.Ha;
    }
  }
  return out;
}

function axis(nodes: readonly number[], x: number) {
  const v = Math.min(Math.max(x, nodes[0]!), nodes[nodes.length - 1]!);
  let hi = 1;
  while (hi < nodes.length - 1 && nodes[hi]! < v) hi++;
  return [hi - 1, (v - nodes[hi - 1]!) / (nodes[hi]! - nodes[hi - 1]!)] as const;
}

/** Trilinear band weights at (total O/H, age, log U), as `neb_weight` in WGSL. */
export function nebWeight(table: Float32Array, oh: number, ageYr: number, logU: number): [number, number, number, number] {
  const na = NEB_LOG_AGE.length, nu = NEB_LOG_U.length;
  const [i0, fi] = axis(NEB_LOG_Z, oh - GRID_SOLAR_OH);
  const [j0, fj] = axis(NEB_LOG_AGE, Math.log10(ageYr));
  const [k0, fk] = axis(NEB_LOG_U, logU);
  const out: [number, number, number, number] = [0, 0, 0, 0];
  for (let di = 0; di < 2; di++) for (let dj = 0; dj < 2; dj++) for (let dk = 0; dk < 2; dk++) {
    const w = (di ? fi : 1 - fi) * (dj ? fj : 1 - fj) * (dk ? fk : 1 - fk);
    const o = (((i0 + di) * na + j0 + dj) * nu + k0 + dk) * 4;
    for (let c = 0; c < 4; c++) out[c] = out[c]! + w * table[o + c]!;
  }
  return out;
}

/**
 * Nebular emission of a volume sample (`neb_emit3`): neb = (j_rec H II
 * smooth, j_rec DIG, x_ion, total 12 + log O/H), j_rec as Hα luminosity
 * density. Returns band-mean f_nu density in frame units.
 */
export function nebEmit3(table: Float32Array, frame: NebFrame, neb: [number, number, number, number]) {
  const h = nebWeight(table, neb[3], frame.hiiAgeYr, frame.hiiLogU);
  const d = nebWeight(table, neb[3], frame.digAgeYr, frame.digLogU);
  return [0, 1, 2].map((c) => frame.scale * (neb[0] * h[c]! + neb[1] * d[c]!)) as [number, number, number];
}

// --------------------------------------------- ionising photon fate (Q split)

/**
 * Fate of the ionising photons a young population emits (the split the
 * population model hands to this module, POPULATIONS.md 5.3; it replaces
 * ABSORBED_PER_SFR's 0.65 and DIG_FRACTION). Priors, not fits:
 * - dustInHii: absorbed by dust inside H II regions before ionising H,
 *   ~0.3 (Inoue 2001 [recall]);
 * - escape: leaving the galaxy, a few per cent in local discs [recall];
 * - dig: of the photons H absorbs, the share outside H II regions; the DIG
 *   carries ~0.4 of disc Hα (Oey et al. 2007, SINGG [recall]).
 * (1 - 0.3)(1 - 0.05) = 0.665 of Q recombines: Hα/SFR is 0.665 of KE12's
 * all-absorbed value by construction (the G9 consistency gate).
 */
export const ION_FATE = { dustInHii: 0.3, escape: 0.05, dig: 0.4 } as const;

/**
 * Hα luminosity (erg/s, or per volume for a Q density) of the H II and DIG
 * parts of a smooth young population's Q: j_rec,HII and j_rec,DIG for the
 * fill's C1.z,w. T_e and n_e set Hα per recombination (Case B).
 */
export function recombinationFromQ(q: number, teK = 1e4, neCm3 = 100) {
  const absorbed = q * (1 - ION_FATE.dustInHii) * (1 - ION_FATE.escape);
  const perPhoton = caseBPerPhoton('Ha', teK, neCm3);
  return { hii: absorbed * (1 - ION_FATE.dig) * perPhoton, dig: absorbed * ION_FATE.dig * perPhoton };
}

/**
 * Clusters above this Q become H II shell prims; the rest stay in the smooth
 * Q (POPULATIONS.md 3.5). About one O7 V star (Martins et al. 2005 [recall]).
 */
export const HII_PRIM_MIN_Q = 1e49;

// ----------------------------------------------------------- H II shells

export interface HiiShell {
  /** Inner (wind cavity) and outer ionised radii, pc. */
  rInPc: number; rOutPc: number;
  q: number; neCm3: number; teK: number; oh: number; ageYr: number; logU: number;
  /** Hα volume emissivity in the shell, erg s^-1 cm^-3. */
  jHa: number;
}

const PC_CM = 3.085677581e18;

/**
 * An H II region as an analytic shell prim (BRICKS.md 4.5): the ionised gas
 * fills the volume a Strömgren sphere would, outside the wind-blown cavity
 * (Weaver et al. 1977 similarity, R ~ (L/rho)^0.2 t^0.6, as hii-nebulae.ts),
 * so total recombinations equal Q at any cavity size. Uniform n_e in the
 * shell; T_e from the gas-phase O/H of ionised gas.
 */
export function hiiShell(q: number, neCm3: number, oh: number, ageYr: number, gasOHIonised: number): HiiShell {
  const teK = electronTemperature(gasOHIonised);
  const alpha = alphaB(teK, neCm3);
  const rS = Math.cbrt(3 * q / (4 * Math.PI * alpha * neCm3 * neCm3)) / PC_CM;
  const rIn = 28 * (q / 1e49 / neCm3) ** 0.2 * (ageYr / 1e6) ** 0.6;
  const rOut = Math.cbrt(rIn ** 3 + rS ** 3);
  // U at the ionisation front of the shell: Q / (4 pi R_out^2 n c).
  const logU = Math.log10(q / (4 * Math.PI * (rOut * PC_CM) ** 2 * neCm3 * 2.99792458e10));
  const jHa = caseBPerPhoton('Ha', teK, neCm3) * alpha * neCm3 * neCm3;
  return { rInPc: rIn, rOutPc: rOut, q, neCm3, teK, oh, ageYr, logU, jHa };
}

/** Chord length (pc) through the shell at impact parameter b (pc). */
export function shellChord(s: Pick<HiiShell, 'rInPc' | 'rOutPc'>, bPc: number) {
  const outer = Math.sqrt(Math.max(s.rOutPc ** 2 - bPc * bPc, 0));
  const inner = Math.sqrt(Math.max(s.rInPc ** 2 - bPc * bPc, 0));
  return 2 * (outer - inner);
}

// ------------------------------------------------------ dust IR emission (S4)

/**
 * Dust mass per H of the WD01 R_V = 3.1 grain model (D03 table header,
 * 1.398e-26 g/H), with which the DL07 MW3.1 spectra were computed.
 */
export const DUST_MASS_PER_H = 1.398e-26;
export const DUST_IR_LOG_U = dustIr.log10U;
export const DUST_IR_Q_PAH = dustIr.qPAH;

/**
 * Per-frame dust IR table: [log U][q_PAH] vec4, xyz the band-mean L_nu per
 * unit emitted power (Hz^-1) of dust heated by one MMP83 intensity U (Draine
 * & Li 2007), w the absorbed (= emitted) power per H at U = 1 for that q_PAH.
 * Emission is local energy balance: a voxel emits exactly what its dust
 * absorbs (BRICKS.md 5.5), so only the spectral shape comes from the table.
 */
export function dustIrBandTable(bandIds: readonly [string, string, string], redshiftZ = 0) {
  const nu = DUST_IR_LOG_U.length, nq = DUST_IR_Q_PAH.length;
  const lam = dustIr.lambdaUm, lnLam = lam.map(Math.log);
  const out = new Float32Array(nu * nq * 4);
  for (let i = 0; i < nu; i++) for (let j = 0; j < nq; j++) {
    const row = dustIr.log10LnuPerP[i]![j]!;
    const f = (um: number) => {
      if (um <= lam[0]! || um >= lam[lam.length - 1]!) return 0;
      const x = Math.log(um);
      let k = 1;
      while (k < lnLam.length - 1 && lnLam[k]! < x) k++;
      const t = (x - lnLam[k - 1]!) / (lnLam[k]! - lnLam[k - 1]!);
      return 10 ** ((1 - t) * row[k - 1]! + t * row[k]!);
    };
    const o = (i * nq + j) * 4;
    bandIds.forEach((b, c) => { out[o + c] = bandMean(b, f, redshiftZ); });
    out[o + 3] = dustIr.powerPerH[i]![j]! / 10 ** DUST_IR_LOG_U[i]!;
  }
  return out;
}

/**
 * Band emission per volume of dust of mass density rhoDust (g per volume)
 * absorbing pAbsPerGram (erg s^-1 g^-1) from the light groups, as
 * `dust_ir_emit3`: U = pAbs M_d/H / P(U = 1), shape bilinear in (log U, q_PAH).
 */
export function dustIrEmit3(table: Float32Array, pAbsPerGram: number, rhoDust: number, qPah: number) {
  const nq = DUST_IR_Q_PAH.length;
  const [j0, fj] = axis(DUST_IR_Q_PAH, qPah);
  const p1 = (1 - fj) * table[(j0) * 4 + 3]! + fj * table[(j0 + 1) * 4 + 3]!;
  const [i0, fi] = axis(DUST_IR_LOG_U, Math.log10(Math.max(pAbsPerGram * DUST_MASS_PER_H / p1, 1e-30)));
  const out: [number, number, number] = [0, 0, 0];
  for (let di = 0; di < 2; di++) for (let dj = 0; dj < 2; dj++) {
    const w = (di ? fi : 1 - fi) * (dj ? fj : 1 - fj), o = ((i0 + di) * nq + j0 + dj) * 4;
    for (let c = 0; c < 3; c++) out[c] = out[c]! + w * table[o + c]!;
  }
  const power = pAbsPerGram * rhoDust;
  return out.map((v) => v * power) as [number, number, number];
}
