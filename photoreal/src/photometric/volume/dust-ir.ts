/**
 * Dust IR band table (binding 21, dust-ir.wgsl) and its CPU twin. The
 * spectral shape is the renderer's compiled band LUT (spectra.ts
 * compileBandLut): DL07 MW3.1 diffuse-dust band flux per 1e6 L_sun,bol of
 * emitted power on the SED table's (q_PAH x U_min) grid, per frame channel
 * with every channel mix, film stock and the observer's flux scale applied.
 * Emission is local energy balance (BRICKS.md 5.5): only the shape comes
 * from the table, the amplitude is the power the dust absorbs.
 */
import {
  BAND_LUT_HEADER_VEC4S, BAND_LUT_N_DUST, BAND_LUT_N_QPAH, BAND_LUT_N_STAR, BAND_LUT_N_UMIN,
} from '../generated/config';
import sedTable from '../default_sed_v2.json';

export const DIR_ROWS = 64;
export const DIR_AXES = 56;
export const DUST_MASS_PER_H = 1.398e-26;
/**
 * Absorbed (= emitted) power per H at U = 1 of DL07 MW3.1 dust, mean over
 * q_PAH (4.43-4.56e-24 erg/s/H; phys/nebular-lines a40d892e data/dust-ir.json).
 */
export const DUST_IR_P1_PER_H = 4.47e-24;
/** Extinction cross-section at V per gram of dust: tau_V / N_H = 4.88e-22 cm^2 (A_V / N_H = 5.3e-22) over 1.398e-26 g/H. */
export const DUST_K_V_CM2_PER_G = 4.88e-22 / DUST_MASS_PER_H;
/**
 * Mean absorption cross-section of dust for starlight over its V extinction
 * (bolometric). Interim constant until the light groups carry their own
 * component SEDs (S3, node stats): an old disc population absorbs at about
 * its optical albedo-corrected value, a young one well above it.
 */
export const DUST_ABS_BOL_OVER_V = 1.0;
/** q_PAH until x_ion is filled (S3): the DL07 Milky Way value. */
export const DUST_Q_PAH_DEFAULT = 0.025;
const LSUN_ERG = 3.828e33;
const KPC_CM = 3.0857e21;

/** Light-group flux to absorbed power per gram: c_F = K_V 1e6 L_sun / (cm per world unit)^2 (frame row 3.y). */
export function dustIrFluxScale(kpcPerUnit: number): number {
  const cm = kpcPerUnit * KPC_CM;
  return DUST_K_V_CM2_PER_G * 1e6 * LSUN_ERG / (cm * cm);
}

/** The binding-21 table from a compiled band LUT (vec4 rows). */
export function dustIrTable(lut: Float32Array): Float32Array {
  const out = new Float32Array(4 * DIR_ROWS);
  const nq = BAND_LUT_N_QPAH, nu = BAND_LUT_N_UMIN;
  const offDd = (BAND_LUT_HEADER_VEC4S + 2 * BAND_LUT_N_STAR) * 4;
  void BAND_LUT_N_DUST;
  for (let iq = 0; iq < nq; iq++) for (let iu = 0; iu < nu; iu++) {
    const src = offDd + (iq * nu + iu) * 4, dst = (iu * nq + iq) * 4;
    for (let c = 0; c < 3; c++) out[dst + c] = lut[src + c]!;
  }
  const g = sedTable.grids;
  g.q_pah.slice(0, nq).forEach((q, k) => { out[4 * DIR_AXES + k] = q; });
  g.log10_u_min.slice(0, nu).forEach((u, k) => { out[4 * (DIR_AXES + 2) + k] = u; });
  out.set([DUST_IR_P1_PER_H, nq, nu, 0], 4 * (DIR_AXES + 5));
  return out;
}

function axis(t: Float32Array, first: number, n: number, x: number): [number, number] {
  const node = (k: number) => t[4 * first + k]!;
  const v = Math.min(Math.max(x, node(0)), node(n - 1));
  let hi = 1;
  while (hi < n - 1 && node(hi) < v) hi++;
  const lo = node(hi - 1);
  return [hi - 1, (v - lo) / Math.max(node(hi) - lo, 1e-12)];
}

/** Twin of dust_ir_emit3: band flux per volume for absorbed power per gram pAbs and power density `power`. */
export function dustIrEmit3(t: Float32Array, pAbs: number, power: number, qPah: number): [number, number, number] {
  const h = DIR_AXES + 5, nq = t[4 * h + 1]!, nu = t[4 * h + 2]!;
  const [qi, qf] = axis(t, DIR_AXES, nq, qPah);
  const [ui, uf] = axis(t, DIR_AXES + 2, nu, Math.log2(Math.max(pAbs * DUST_MASS_PER_H / t[4 * h]!, 1e-30)) * 0.30103);
  const out: [number, number, number] = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const at = (i: number, j: number) => t[4 * (i * nq + j) + c]!;
    const a = at(ui, qi) + (at(ui, qi + 1) - at(ui, qi)) * qf;
    const b = at(ui + 1, qi) + (at(ui + 1, qi + 1) - at(ui + 1, qi)) * qf;
    out[c] = (a + (b - a) * uf) * power;
  }
  return out;
}
