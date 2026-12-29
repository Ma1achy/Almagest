// From the stuff of a planet to the rocks of its crust: core, mantle, floating first crust, melts that rise later.
// Oxides in weight per cent. The balance is exact; how elements divide between melt and solid is a fit (DERIVED/PRIOR).
import { type Mix, blend, normal } from './minerals.ts';

export const OX = { SiO2: 60.084, TiO2: 79.866, Al2O3: 101.961, FeO: 71.844, MgO: 40.304, CaO: 56.077, Na2O: 61.979, K2O: 94.196, S: 32.06 } as const;
export type Oxide = keyof typeof OX;
export type Rock = Partial<Record<Oxide, number>> & { Th?: number; U?: number };    // Th, U in ppm
const KEYS = Object.keys(OX) as Oxide[];
export const scaled = (r: Rock): Rock => { let s = 0; for (const k of KEYS) s += r[k] ?? 0; const o: Rock = { Th: r.Th, U: r.U }; for (const k of KEYS) o[k] = (r[k] ?? 0) * 100 / s; return o; };

/** Normative minerals of a rock: every atom of the oxides goes into one mineral, in the usual order. */
export function norm(r: Rock): Mix {
  const n = {} as Record<Oxide, number>; for (const k of KEYS) n[k] = (r[k] ?? 0) / OX[k];
  const g = (f: number, mol: number) => f * mol, m: Mix = {};
  // sulphur first: with iron while there is any, else calcium and magnesium (reduced planets)
  const fs0 = Math.min(n.S, n.FeO * 0.8); m.troilite = fs0 * 87.905; n.FeO -= fs0; n.S -= fs0; let give = fs0;
  const cs = Math.min(n.S, n.CaO * 0.4); m.oldhamite = cs * 72.138; n.CaO -= cs; n.S -= cs; give += cs; m.niningerite = n.S * 56.365; n.MgO -= n.S; give += n.S; void give;
  const ilm = Math.min(n.TiO2, n.FeO); m.ilmenite = ilm * 151.71; n.FeO -= ilm; n.TiO2 -= ilm;
  if (n.TiO2 > 0) { n.SiO2 += n.TiO2 * 79.866 / 60.084; }                    // no iron left for it: counted as silica (Mercury-like, under 1 %)
  const or = Math.min(n.K2O, n.Al2O3); m.orthoclase = 2 * or * 278.33; n.Al2O3 -= or; n.SiO2 -= 6 * or;
  const ab = Math.min(n.Na2O, n.Al2O3); m.albite = 2 * ab * 262.22; n.Al2O3 -= ab; n.SiO2 -= 6 * ab;
  const an = Math.min(n.CaO, n.Al2O3); m.anorthite = an * 278.21; n.CaO -= an; n.Al2O3 -= an; n.SiO2 -= 2 * an;
  if (n.Al2O3 > 0) { const sp = Math.min(n.Al2O3, n.MgO); m.spinel = sp * 142.265; n.MgO -= sp; }
  const fm = n.MgO + n.FeO, x = fm > 0 ? n.MgO / fm : 1;
  let di = Math.min(n.CaO, fm), hy = fm - di, si = n.SiO2 - 2 * di;
  if (si < hy / 2) { const need = hy / 2 - si, k = Math.min(di, need / 1.5); di -= k; hy += k; si += 2 * k; }        // short of silica: less diopside, more olivine; spare lime is dropped below
  const ol = Math.max(0, Math.min(hy, 2 * (hy - si))) / 2, py = hy - 2 * ol, q = Math.max(0, si - py - ol);
  m.diopside = di * x * 216.55; m.hedenbergite = di * (1 - x) * 248.09; m.enstatite = py * x * 100.39; m.ferrosilite = py * (1 - x) * 131.93; m.forsterite = ol * x * 140.69; m.fayalite = ol * (1 - x) * 203.77; m.quartz = q * 60.084; void g;
  const s = Object.values(m).reduce((a, b) => a + b, 0);
  if (r.Th) m.thoria = r.Th * 1e-6 * 1.138 * s; if (r.U) m.urania = r.U * 1e-6 * 1.134 * s;
  return normal(m);
}

/** Share left in the solid relative to the melt when a dry mantle melts at low pressure. Traces PRIOR; the main oxides
 *  are bulk values chosen so that one set turns the published mantles of Moon, Mars and Vesta into their basalts. */
const D: Record<Oxide, number> = { SiO2: 0.93, TiO2: 0.05, Al2O3: 0.13, FeO: 0.86, MgO: 4.6, CaO: 0.13, Na2O: 0.05, K2O: 0.005, S: 0.5 };
/** Melt from a share F of the mantle (batch melting), 100 %. */
export function melt(mantle: Rock, F: number): Rock {
  const d = (k: Oxide) => (k === 'MgO' ? Math.max(1.2, 5.2 - 9 * F) : D[k]);          // hotter, larger melts take more magnesium
  const o: Rock = {}; for (const k of KEYS) o[k] = (mantle[k] ?? 0) / (d(k) + F * (1 - d(k))); const r = scaled(o);
  r.Th = (mantle.Th ?? 0) / (0.002 + F * 0.998); r.U = (mantle.U ?? 0) / (0.002 + F * 0.998); return r;
}
/** The record's chemistry. */
export interface Bulk {
  mass: number;                 // of Earth
  silicate: Rock;               // mantle and crust together
  metal: number;                // core share by mass
  carbon: number;               // share of the silicate part, if oxygen is too scarce to burn it
  water: number;                // share of the silicate part
}
export interface Layers { basaltLow: Mix; basaltHigh: Mix; first: 'plagioclase' | 'graphite' | 'none'; upper: Mix; lower: Mix; mantle: Mix; residue: Mix; anorthite: number }
/** Rocks of the crust. A dry, small, iron-bearing magma ocean floats plagioclase; a reduced one with spare carbon floats graphite. */
export function differentiate(b: Bulk, o: { lowF?: number; highF?: number } = {}): Layers {
  const sil = scaled(b.silicate), n = norm({ ...sil, Th: 0, U: 0 }), an = n.anorthite ?? 0, ab = n.albite ?? 0, or = n.orthoclase ?? 0, A = an / (an + ab + 1e-9), plag: Mix = { anorthite: an, albite: ab, orthoclase: or };
  const floats = b.mass < 0.03 && (sil.FeO ?? 0) > 5 && b.water < 1e-3, graphite = b.carbon > 1e-3 && (sil.FeO ?? 0) < 2;
  const low = melt(sil, o.lowF ?? 0.07), high = melt(sil, o.highF ?? 0.16), late = melt(sil, 0.22);
  const mafic = norm({ ...late, Al2O3: 1.2, Na2O: 0, K2O: 0 }), Th = (sil.Th ?? 0);
  const layer = (p: number, th: number): Mix => { const m = blend([plag, p], [mafic, 1 - p]); return { ...m, thoria: th * 1.138e-6, urania: th * 0.27 * 1.134e-6 }; };
  const upper = floats ? layer(0.735, Th * 3.2) : norm(melt(sil, 0.1)), lower = floats ? layer(0.61, Th * 8) : norm(melt(sil, 0.18));   // 85 and 65 % plagioclase by volume
  return { basaltLow: norm(low), basaltHigh: norm(high), first: floats ? 'plagioclase' : graphite ? 'graphite' : 'none', upper, lower, mantle: norm(sil), residue: normal({ ...norm(sil), anorthite: 0, albite: 0 }), anorthite: A };
}
