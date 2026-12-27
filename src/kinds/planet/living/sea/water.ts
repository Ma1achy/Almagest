/**
 * Light in the water of a living planet: what the water is made of, how it takes and turns light by wavelength, and the light that has been turned more than once, solved as
 * level layers. From planet-ocean/src/dive (light.rs, field.rs; cloud/alien-seas-2 289eefed4), its numbers untouched. Metres and um.
 * Tables: absorption of pure water, Pope and Fry 1997 and Mason and others 2016; turning by angle, Petzold 1972; pigment, Bricaud and others 1995: all as the old maker read them
 * in the open package `jerlov` 1.45. Over 0.725 um PRIOR; past 0.95 um the drops' table (gas.ts).
 */
import { smooth } from '../../../../makers/flora/kit';
import { soaks } from '../air/gas';
import type { Planet } from '../record';

/** What is in the water: living pigment, mg/m3; brown matter dissolved from plants, 1/m at 0.44 um; silt, g/m3; pale chalk or broken shell, 1/m of scattering. */
export interface Water { chl: number; cdom: number; silt: number; chalk: number; /** What else is dissolved in it: middle and half width, nm, and what it takes there, 1/m. */ dyes?: readonly (readonly [nm: number, half: number, takes: number])[] }
/** 1/m by nm, every 10 from 300. */
const PURE = [0.00467, 0.00236, 0.00147, 0.00107, 0.00085, 0.00089, 0.00106, 0.00124, 0.00143, 0.00170, 0.0045, 0.00473, 0.00454, 0.00495, 0.00635, 0.00922, 0.00979, 0.0106, 0.0127, 0.0150, 0.0204, 0.0325, 0.0409, 0.0434, 0.0474, 0.0565, 0.0619, 0.0695, 0.0896, 0.1351, 0.2224, 0.2644, 0.2755, 0.2916, 0.3108, 0.340, 0.410, 0.439, 0.465, 0.516, 0.624, 0.827, 1.231], INFRA = [[720, 1.231], [740, 2.38], [760, 2.60], [800, 2.10], [840, 3.9], [880, 5.6], [900, 6.8], [950, 39]];
/** nm; absorption A chl^(1 - B), 1/m. */
const PIGMENT = [[400, 0.0263, 0.282], [420, 0.0356, 0.299], [440, 0.0403, 0.332], [460, 0.0350, 0.365], [480, 0.0301, 0.377], [500, 0.0230, 0.321], [520, 0.0143, 0.196], [540, 0.0097, 0.090], [560, 0.0062, 0.016], [580, 0.0053, 0.035], [600, 0.0054, 0.092], [620, 0.0065, 0.064], [640, 0.0077, 0.098], [660, 0.0115, 0.121], [680, 0.0182, 0.155], [700, 0.0030, -0.034]];
/** Degrees; share a steradian of all that is turned; share turned by less. */
const TURNED = [[0.1, 2983, 0.1254], [0.2, 1028, 0.1717], [0.5, 245.2, 0.2610], [1, 75.9, 0.3522], [2, 21.69, 0.4601], [5, 3.736, 0.6188], [10, 0.9842, 0.7462], [15, 0.4239, 0.8221], [20, 0.2021, 0.8700], [30, 0.0660, 0.9223], [45, 0.01892, 0.9573], [60, 0.00793, 0.9731], [75, 0.00401, 0.9817], [85, 0.002756, 0.9853], [90, 0.002393, 0.9867], [100, 0.001992, 0.9890], [110, 0.00186, 0.9910], [120, 0.001814, 0.9929], [130, 0.001859, 0.9945], [140, 0.002036, 0.9960], [150, 0.002389, 0.9974], [160, 0.003043, 0.9986], [165, 0.003572, 0.9991], [170, 0.004289, 0.9996], [175, 0.004497, 0.9999], [180, 0.004704, 1]] as const;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export function pure(nm: number): number {
  if (nm < 720) { const u = Math.min(Math.max((nm - 300) / 10, 0), 41.999), i = Math.floor(u); return mix(PURE[i]!, PURE[i + 1]!, u - i); }
  if (nm > 950) return Math.max(soaks(nm / 1000), 39);
  const i = Math.max(1, INFRA.findIndex(p => p[0]! >= nm)), [a, b] = [INFRA[i - 1]!, INFRA[i]!];
  return mix(a[1]!, b[1]!, (nm - a[0]!) / (b[0]! - a[0]!));
}
export function pigment(nm: number, chl: number): number {
  if (chl <= 0 || nm > 740) return 0;
  const u = Math.min(Math.max((nm - 400) / 20, 0), 14.999), i = Math.floor(u), f = (k: number) => PIGMENT[k]![1]! * chl ** (1 - PIGMENT[k]![2]!), v = mix(f(i), f(i + 1), u - i);
  return nm > 700 ? v * smooth(740, 700, nm) : v;
}
/** 1/m: taken; turned by the water's own molecules, and by what floats in it. */
export function optics(w: Water, um: number): { takes: number; molecules: number; grains: number } {
  const nm = um * 1000, brown = Math.min(Math.exp(-0.014 * (nm - 440)), 20);
  return {
    takes: pure(nm) + pigment(nm, w.chl) + (0.012 * w.chl ** 0.65 + w.cdom) * brown + w.silt * 0.036 * Math.min(Math.exp(-0.0115 * (nm - 440)), 20) + (w.dyes ?? []).reduce((s, [at, half, k]) => s + k * Math.exp(-(((nm - at) / half) ** 2)), 0),
    molecules: 1.93e-3 * (550 / nm) ** 4.32, grains: um > 20 ? 0 : (w.chl > 0 ? 0.30 * w.chl ** 0.62 * 550 / nm : 0) + 0.5 * w.silt * (550 / nm) ** 0.3 + w.chalk,
  };
}
/** Light turned by less than this, degrees, is blur of the picture and not lost: the peak is too sharp for any other way. */
export const CUT = 7;
function between(deg: number, k: 1 | 2): number {
  const d = Math.max(deg, 0.1), i = TURNED.findIndex(p => d <= p[0]);
  if (i < 1) return i ? TURNED[TURNED.length - 1]![k] : TURNED[0]![k];
  const [a, b] = [TURNED[i - 1]!, TURNED[i]!], t = Math.log(d / a[0]) / Math.log(b[0] / a[0]);
  return k === 1 ? Math.exp(mix(Math.log(a[1]), Math.log(b[1]), t)) : mix(a[2], b[2], t);
}
/** Share of the grains' turning that stays inside CUT, the rest levelled there. */
export const KEPT = between(CUT, 2) - between(CUT, 1) * 2 * Math.PI * (1 - Math.cos(CUT * Math.PI / 180));
/** Per steradian by the cosine of the turn: grains without that peak (their whole is 1 - KEPT), and molecules (Morel 1974). */
export const byGrains = (c: number): number => between(Math.max(CUT, Math.acos(Math.min(1, Math.max(-1, c))) * 180 / Math.PI), 1), byMolecules = (c: number): number => 0.06225 * (1 + 0.835 * c * c);

/** Share mirrored at a level surface (Fresnel), `n`: index beyond over index here. */
export function mirror(cos: number, n: number): number {
  const c = Math.min(1, Math.max(0, cos)), g2 = n * n - 1 + c * c;
  if (g2 <= 0) return 1;
  const g = Math.sqrt(g2), a = (g - c) / (g + c), b = (c * (g + c) - 1) / (c * (g - c) + 1);
  return 0.5 * a * a * (1 + b * b);
}

/**
 * The open sea of a world by its own record, and what a coast adds. Life needs light, warmth between ice and 40 C and what rock gives it: most of the open sea is a desert (chlorophyll
 * 0.05 to 0.3 mg/m3 on Earth), cool seas are richer. What the record itself says of its water (`sea`) goes before all that. An old world without oxygen in its air has little life and clear water. PRIOR in its strengths, inside the measured span of Jerlov's types.
 */
export function waterOf(p: Planet): Water {
  const C = p.warmth - 273.15, alive = smooth(-4, 6, C) * smooth(45, 30, C) * smooth(0.002, 0.1, p.gases.o2 ?? 0), cool = 1 + 1.5 * smooth(18, 6, C), haze = p.hazeKind === 'dust' ? 0.02 * p.haze : 0;
  return { chl: 0.12 * alive * cool + 0.01, cdom: 0.003 * alive * cool, silt: haze, chalk: 0, ...p.sea };
}
/** Near land: `deep`, m of water; `river`, 0 to 1. Shallows are stirred and fed; rivers bring silt and brown water. */
export const byShore = (w: Water, deep: number, river: number): Water => { const near = Math.exp(-deep / 25), alive = w.chl > 0.02 ? 1 : 0; return { chl: w.chl * (1 + 5 * near) + 1.2 * river * alive, cdom: w.cdom + (0.03 * near + 0.4 * river) * alive, silt: w.silt + 0.15 * near ** 2 + 5 * river, chalk: w.chalk }; };

/** Depths, m over the deepest, and slopes of the solved light: `UPS` even steps of the cosine from straight down (-1) to straight up (1), the way light travels. */
export const DEPTHS = 16, UPS = 16;
export const depthAt = (k: number, deepest: number): number => deepest * (k / (DEPTHS - 1)) ** 2;
const cosAt = (o: number) => -1 + 2 * (o + 0.5) / UPS;
/** Turning between two slopes, the mean all round, each row whole: [from][to]. */
const ROUND = (() => {
  const N = 48, of = (f: (c: number) => number, whole: number) => Array.from({ length: UPS }, (_, b) => {
    const row = Array.from({ length: UPS }, (_, a) => { let s = 0; for (const e of [-0.3, 0, 0.3]) { const u = cosAt(a) + e * 2 / UPS, v = cosAt(b), r = Math.sqrt((1 - u * u) * (1 - v * v)); for (let i = 0; i < N; i++) s += f(u * v + r * Math.cos(2 * Math.PI * (i + 0.5) / N)); } return s; }), all = row.reduce((x, y) => x + y, 0);
    return row.map(x => x / all * whole);
  });
  return { molecules: of(byMolecules, 1), grains: of(byGrains, 1 - KEPT) };
})();
export interface Lit { /** Radiance by depth and slope, first turn of the sun left out of `turned`. */ along: Float64Array; /** Light turned toward each slope, a metre, but for the sun's first turn. */ turned: Float64Array; rounds: number }
/**
 * One wavelength, order after order. `sun`: cosine of the sun's way in the water, light 1 just under the surface on a face turned to it, or 0 for no sun; `sky`: radiance that comes down inside
 * the surface at each slope. `floor`: share the bottom sends back.
 */
export function solve(o: { takes: number; molecules: number; grains: number }, sun: number, sky: (cosDown: number) => number, deepest: number, floor: number, index = 1.34): Lit {
  const K = DEPTHS, D = UPS, om = 4 * Math.PI / D, k_ = o.takes + o.molecules + o.grains * (1 - KEPT), z = Array.from({ length: K }, (_, k) => depthAt(k, deepest)), beam = (d: number) => sun > 0 ? Math.exp(-k_ * d / sun) : 0;
  // The sun's first turn, the mean all round, whole.
  const own = (f: (c: number) => number, whole: number) => { const row = Array.from({ length: D }, (_, a) => { let s = 0; const u = cosAt(a), r = Math.sqrt((1 - u * u) * Math.max(0, 1 - sun * sun)); for (let i = 0; i < 64; i++) s += f(-u * sun + r * Math.cos(2 * Math.PI * (i + 0.5) / 64)); return s; }), all = row.reduce((x, y) => x + y, 0) || 1; return row.map(x => x / all * whole / om); };
  const fm = own(byMolecules, 1), fg = own(byGrains, 1 - KEPT), first = new Float64Array(K * D), along = new Float64Array(K * D), j = new Float64Array(K * D);
  for (let k = 0; k < K; k++) for (let a = 0; a < D; a++) first[k * D + a] = (o.molecules * fm[a]! + o.grains * fg[a]!) * beam(z[k]!);
  j.set(first);
  let rounds = 0;
  for (; rounds < 200; rounds++) {
    const old = along.slice();
    for (let a = 0; a < D; a++) {
      const mu = cosAt(a), step = (v: number, k0: number, k1: number) => { const s = Math.abs(z[k1]! - z[k0]!) / Math.abs(mu), t = Math.exp(-k_ * s), q = k_ * s;
        // The source runs straight between two depths.
        const [x, y] = [j[k0 * D + a]!, j[k1 * D + a]!], w1 = q > 1e-3 ? 1 - (1 - t) / q : q / 2, w0 = q > 1e-3 ? (1 - t) - w1 : q / 2; return v * t + (x * w0 + y * w1) / k_; };
      if (mu < 0) { along[a] = sky(-mu) + old[D - 1 - a]! * mirror(-mu, 1 / index); for (let k = 1; k < K; k++) along[k * D + a] = step(along[(k - 1) * D + a]!, k - 1, k); }
      else { let e = beam(z[K - 1]!) * Math.max(sun, 0); for (let b = 0; b < D; b++) if (cosAt(b) < 0) e -= cosAt(b) * om * old[(K - 1) * D + b]!; along[(K - 1) * D + a] = e * floor / Math.PI; for (let k = K - 2; k >= 0; k--) along[k * D + a] = step(along[(k + 1) * D + a]!, k + 1, k); }
    }
    let off = 0, most = 1e-30;
    for (let k = 0; k < K; k++) for (let a = 0; a < D; a++) { let s = first[k * D + a]!; for (let b = 0; b < D; b++) s += along[k * D + b]! * (ROUND.molecules[b]![a]! * o.molecules + ROUND.grains[b]![a]! * o.grains); j[k * D + a] = s; off = Math.max(off, Math.abs(along[k * D + a]! - old[k * D + a]!)); most = Math.max(most, along[k * D + a]!); }
    if (off < 2e-4 * most) break;
  }
  return { along, turned: j.map((x, i) => x - first[i]!), rounds };
}
/** Light on a level face at a layer, from above or below, without the sun's own beam. */
export const onLevel = (l: Lit, k: number, up: boolean): number => { let e = 0; for (let a = 0; a < UPS; a++) { const c = cosAt(a); if (up ? c < 0 : c > 0) e += Math.abs(c) * 4 * Math.PI / UPS * l.along[k * UPS + a]!; } return e; };

/** Heights of the sun in the water that are solved, and the sky's own light after them. A sun on the horizon still comes down steeply: cosines from the edge of the bright circle to 1. */
export const HEIGHTS = 6, SOURCES = HEIGHTS + 1, INDEX = 1.34, STEEPEST = Math.sqrt(1 - 1 / INDEX ** 2);
/** Entries of the grains' turning, even in the root of the angle. */
export const TURNS = 64;
/** Rows of four, behind the air's tables (engine/body/shaders/air.wgsl, WaterData): head, turning, then for each source and depth 16 slopes of `along` and of `turned`, then the light on level faces. */
export const WATER_ROWS = 4 + TURNS / 4 + 2 * SOURCES * DEPTHS * UPS + 2 * SOURCES * DEPTHS;
/** The deepest layer: where a hundredth of a hundredth is left of the clearest colour, at most 400 m. */
export const deepestOf = (k: readonly number[]): number => Math.min(400, Math.max(20, 9 / Math.min(...k)));
/** `band(c, f)`: the mean of f over band c. */
export type Band = (c: number, f: (um: number) => number) => number;
/** The one water of a sea in three bands, seen from above and from inside. What is taken is the mean of what passes some metres: a band with one clear wavelength is not dark. */
export const seaIn = (w: Water, band: Band) => [0, 1, 2].map(c => ({ takes: Math.min(-Math.log(Math.max(band(c, um => Math.exp(-Math.min(4 * optics(w, um).takes, 60))), 1e-26)) / 4, 1e4), molecules: band(c, um => optics(w, um).molecules), grains: band(c, um => optics(w, um).grains) }));
/** Of the light that comes in through the surface, the share that deep water sends back up inside it, as a dull face would: the solved light, the sun some way up. */
export function sentUp(o: { takes: number; molecules: number; grains: number }): number {
  const sun = 0.85, k = o.takes + o.molecules + o.grains * (1 - KEPT);
  return k > 50 ? 0 : Math.PI * solve(o, sun, () => 0, Math.min(400, 9 / k), 0, INDEX).along[UPS - 1]! / sun;
}
/** The whole table for one water in three bands. Two milliseconds a step. */
export function* waterSteps(w: Water, band: Band, floor: readonly number[]): Generator<void, Float32Array<ArrayBuffer>> {
  const out = new Float32Array(4 * WATER_ROWS), o = seaIn(w, band);
  const deepest = deepestOf(o.map(x => x.takes + x.molecules + x.grains * (1 - KEPT))), base = 4 * (4 + TURNS / 4), size = 4 * DEPTHS * UPS;
  o.forEach((x, c) => { out[c] = x.takes; out[4 + c] = x.molecules; out[8 + c] = x.grains; });
  out[3] = 1; out[7] = deepest; out[11] = KEPT;
  for (let i = 0; i < TURNS; i++) out[16 + i] = byGrains(Math.cos(Math.PI * (i / (TURNS - 1)) ** 2));
  for (let s = 0; s < SOURCES; s++) for (let c = 0; c < 3; c++) {
    // The sky is one unit of radiance all over; inside the water it fills the bright circle, brighter by the index squared.
    const l = solve(o[c]!, s < HEIGHTS ? STEEPEST + (1 - STEEPEST) * s / (HEIGHTS - 1) : 0, s < HEIGHTS ? () => 0 : cos => (1 - mirror(cos, 1 / INDEX)) * INDEX ** 2, deepest, floor[c]!, INDEX);
    for (let i = 0; i < DEPTHS * UPS; i++) { out[base + s * size + 4 * i + c] = l.along[i]!; out[base + (SOURCES + s) * size + 4 * i + c] = l.turned[i]!; }
    for (let k = 0; k < DEPTHS; k++) { const at = base + 2 * SOURCES * size + 8 * (s * DEPTHS + k) + c; out[at] = onLevel(l, k, true); out[at + 4] = onLevel(l, k, false); }
    yield;
  }
  return out;
}
