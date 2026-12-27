import { atomicMassU, atomsPerH, type Inventory } from '../../../universe/elements';
import { params as p } from './data/params';

// One elemental composition for gas and dust, per position in the gas field.
//
// Total abundances scale from the local 12 + log(O/H) (makers/galaxy/physics/gas/light/metallicity.ts
// oh12). That scale puts the solar neighbourhood at p.solarOH (Rémy-Ruyer
// et al. 2014, 8.69); the present-day local ISM it describes holds
// O/H = 682 ppm (Hensley & Draine 2021, Table 2: solar plus Galactic
// enrichment), so physical O/H = oh + ISM_OFFSET. At that reference Mg, Si,
// S and Fe follow O in the Hensley & Draine ratios (alpha elements with O,
// Fe with an alpha/Fe that rises at low O/H), N and C follow the Nicholls et
// al. (2017) relations (secondary N, C/O), He their Eq. 4, Ne and Ar their
// Galactic Concordance ratios to O. Depletion onto grains follows Jenkins (2009):
// log(gas fraction) = B_X + A_X (F* - z_X), with the depletion strength F*
// from the phase density. The solid phase is the dust: its mass sets the
// dust-to-gas ratio and its elements the silicate/carbon split. The nebular
// lines read the gas phase, the dust optics and emission read the solid phase.

export const ELEMENTS = ['He', 'C', 'N', 'O', 'Ne', 'Mg', 'Si', 'S', 'Ar', 'Fe'] as const;
export type Element = typeof ELEMENTS[number];

/** Nicholls et al. 2017 (MNRAS 466, 4403) Galactic Concordance, Table 1: 12 + log(X/H). */
export const CONCORDANCE: Record<Element, number> = {
  He: 10.990, C: 8.423, N: 7.790, O: 8.760, Ne: 8.090, Mg: 7.560, Si: 7.500, S: 7.120, Ar: 6.400, Fe: 7.520,
};

/** Hensley & Draine (2021) Table 2 ISM totals, ppm of H. */
const HD21_ISM = { O: 682, Mg: 52.9, Si: 44.6, S: 17.2, Fe: 43.7 };
/** Physical 12 + log(O/H) of the gas the renderer's scale calls solar. */
export const ISM_OFFSET = 12 + Math.log10(HD21_ISM.O * 1e-6) - p.solarOH;

export const MASS = atomicMassU;

/**
 * Jenkins (2009, ApJ 700, 1299) Table 4: [X/H]_gas = B_X + A_X (F* - z_X), as
 * the log gas-phase fraction. Noble gases, N (A = 0) and He do not deplete.
 * At F* = 0.5 these give the gas-phase abundances of Hensley & Draine (2021,
 * Table 2) to <= 0.1 dex once the different reference totals are allowed for
 * (tests/unit/makers/galaxy/physics/abundances.test.ts).
 */
export const JENKINS: Partial<Record<Element, { A: number; B: number; z: number }>> = {
  C: { A: -0.101, B: -0.193, z: 0.803 },
  O: { A: -0.225, B: -0.145, z: 0.598 },
  Mg: { A: -0.997, B: -0.800, z: 0.531 },
  Si: { A: -1.136, B: -0.570, z: 0.305 },
  S: { A: -0.879, B: -0.091, z: 0.290 },
  Fe: { A: -1.285, B: -1.513, z: 0.437 },
};

export type Phase = 'ionised' | 'warm' | 'cold';

/**
 * Depletion strength from the mean density of the sightline, Jenkins (2009)
 * Eq. 10: F* = 0.772 + 0.461 log <n_H>. F* = 0.5 at <n_H> ~ 0.3 cm^-3, the
 * median diffuse sightline (Hensley & Draine 2021). Ionised gas: grain
 * processing in H II regions returns refractory atoms (Orion's gas-phase Fe
 * is depleted by ~1.3-1.5 dex, Esteban et al. 2004), which F* ~ 0.5 gives
 * (Fe -1.6); this is a prior, not a fit.
 */
export function depletionStrength(phase: Phase, nH: number) {
  if (phase === 'ionised') return 0.5;
  return Math.min(Math.max(0.772 + 0.461 * Math.log10(Math.max(nH, 1e-4)), 0), 1);
}

/**
 * Grain growth falls below the Rémy-Ruyer et al. (2014) break: the
 * dust-to-gas ratio steepens from slope 1 to `lowSlope` below
 * 12 + log(O/H) = breakOH, because accretion in the ISM is slower at low
 * metallicity. The condensed fraction of every depleted element is scaled by
 * the same factor, so the atoms that do not condense stay in the gas.
 */
export function growthEfficiency(oh: number) {
  return 10 ** (Math.min(0, oh - p.breakOH) * (p.lowSlope - 1));
}

/**
 * Prior [alpha/Fe] at a given O/H, for callers until the chemistry module
 * supplies chemistry.alphaFe(R, t) (POPULATIONS.md 4.3, stage P1 deletes
 * this): core-collapse yields set alpha/Fe in young, metal-poor gas, [O/Fe]
 * rising to +0.3 at [O/H] = -1 (the thin-to-thick disc trend, e.g. Bensby et
 * al. 2014). A prior on the enrichment history, not a measured local law.
 */
export function alphaFePrior(oh: number) {
  return 0.3 * Math.min(Math.max(-(oh - p.solarOH), 0), 1);
}

/** Total 12 + log(X/H) at a given 12 + log(O/H) and [alpha/Fe]. */
export function totalAbundances(oh: number, alphaFe: number): Record<Element, number> {
  const o = oh + ISM_OFFSET;
  const logOH = o - 12;
  const zeta = 10 ** (o - CONCORDANCE.O);
  // Nicholls et al. 2017 Eq. 3: primary plus secondary nitrogen and carbon.
  const logNO = Math.log10(10 ** -1.732 + 10 ** (logOH + 2.19));
  const logCO = Math.log10(10 ** -0.8 + 10 ** (logOH + 2.72));
  // Their Eq. 4 for helium.
  const he = -1.0783 + Math.log10(1 + 0.17031 * zeta) + 12;
  const toO = (ppm: number) => o + Math.log10(ppm / HD21_ISM.O);
  return {
    He: he, C: o + logCO, N: o + logNO, O: o,
    Ne: o + CONCORDANCE.Ne - CONCORDANCE.O, Ar: o + CONCORDANCE.Ar - CONCORDANCE.O,
    Mg: toO(HD21_ISM.Mg), Si: toO(HD21_ISM.Si), S: toO(HD21_ISM.S), Fe: toO(HD21_ISM.Fe) - alphaFe,
  };
}

export interface Composition {
  oh: number;
  fStar: number;
  /** Number abundances per H atom. */
  total: Record<Element, number>;
  gas: Record<Element, number>;
  solid: Record<Element, number>;
  /** Dust mass over total gas mass (H + He + metals in the gas). */
  dustToGas: number;
  /** Mass fractions of the dust: silicate (Mg, Si, Fe and their O) and carbonaceous (C). */
  silicate: number;
  carbon: number;
}

export function composition(oh: number, phase: Phase, nH: number, alphaFe: number, inherited?: Inventory): Composition {
  const fStar = depletionStrength(phase, nH);
  const growth = growthEfficiency(oh);
  const logTotal = inherited ? undefined : totalAbundances(oh, alphaFe);
  const total = {} as Record<Element, number>, gas = {} as Record<Element, number>, solid = {} as Record<Element, number>;
  for (const el of ELEMENTS) {
    total[el] = inherited ? atomsPerH(inherited, el) : 10 ** (logTotal![el] - 12);
    const j = JENKINS[el];
    const condensed = j ? (1 - Math.min(1, 10 ** (j.B + j.A * (fStar - j.z)))) * growth : 0;
    solid[el] = total[el] * condensed;
    gas[el] = total[el] - solid[el];
  }
  let dust = 0, gasMass = inherited ? MASS.H / inherited.H : MASS.H;
  for (const el of ELEMENTS) {
    dust += solid[el] * MASS[el];
    gasMass += (inherited ? -solid[el] : gas[el]) * MASS[el];
  }
  const carbon = solid.C * MASS.C / Math.max(dust, 1e-30);
  return { oh, fStar, total, gas, solid, dustToGas: dust / gasMass, silicate: 1 - carbon, carbon };
}

/** Gas-phase 12 + log(X/H), the abundances the nebular lines see. */
export function gasPhase(oh: number, alphaFe: number, phase: Phase = 'ionised', nH = 100) {
  const g = composition(oh, phase, nH, alphaFe).gas;
  return Object.fromEntries(ELEMENTS.map((el) => [el, 12 + Math.log10(g[el])])) as Record<Element, number>;
}

/** Dust-to-gas mass ratio relative to its value at the Rémy-Ruyer et al. (2014) solar O/H. */
export function relativeDustToGas(oh: number, alphaFe: number, phase: Phase = 'warm', nH = 0.3, elements?: Inventory) {
  return composition(oh, phase, nH, alphaFe, elements).dustToGas / composition(p.solarOH, phase, nH, 0).dustToGas;
}
