/**
 * The ways the engine stirs whole numbers into chance, each once and by name. A new use takes stream.ts; these are what older makers were tuned on, and
 * another of them would put every stone, leaf and star somewhere else. 32-bit whole numbers only, so shaders and Rust give the same bits.
 * They differ in shifts and factors, never in kind. Answers are signed; `>>> 0` makes them 0 to 2^32.
 */
const I = Math.imul;

/** Shifts 15, 12, 15: land, plants, clouds, and shared/src/planet_noise.rs, stone_noise.rs. */
export const stirLand = (h: number): number => { h = I(h ^ h >>> 15, 0x2c1b3c6d); h = I(h ^ h >>> 12, 0x297a2d39); return h ^ h >>> 15; };
/** Shifts 16, 15, 16: nebulae, stars in trees, far galaxies, the census. */
export const stirSky = (h: number): number => { h = I(h ^ h >>> 16, 0x7feb352d); h = I(h ^ h >>> 15, 0x846ca68b); return h ^ h >>> 16; };
/** Shifts 16, 13, 16, the end of MurmurHash3: detectors. */
export const stirMurmur = (h: number): number => stirLate(I(h ^ h >>> 16, 0x85ebca6b));
/** The same from its second step on, for makers that took the first factor in their own way. */
export const stirLate = (h: number): number => { h = I(h ^ h >>> 13, 0xc2b2ae35); return h ^ h >>> 16; };

/** A cell of space and a seed in one word, by adding. */
export const cellSum = (x: number, y: number, z: number, seed: number): number => I(x, 0x8da6b343) + I(y, 0xd8163841) + I(z, 0xcb1ab31f) + I(seed, 0x165667b1) | 0;
/** The same by exclusive or, without a seed: makers fold theirs in with factors of their own. */
export const cellMix = (x: number, y: number, z: number): number => I(x, 0x8da6b343) ^ I(y, 0xd8163841) ^ I(z, 0xcb1ab31f);

/** From 0 up to, not including, 1. */
export const share = (h: number): number => (h >>> 0) / 4294967296;
/** The k-th draw of a seed: old peoples, their machines, ages of life. */
export const drawOf = (seed: number, k: number): number => share(stirLate(I(seed ^ I(k, 0x9e3779b1), 0x85ebca6b)));
/** Number of a text (FNV-1a). */
export const textWord = (t: string): number => { let h = 2166136261; for (let i = 0; i < t.length; i++) h = I(h ^ t.charCodeAt(i), 16777619); return h; };

/** Steps of a running stream that adds one constant each time (mulberry32). */
export function mulberry(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = s + 0x6d2b79f5 >>> 0; let t = I(s ^ s >>> 15, 1 | s); t = t + I(t ^ t >>> 7, 61 | t) ^ t; return share(t ^ t >>> 14); };
}

/** Value at p of the normal law's inverse integral (Acklam's rational fit, 1e-9), 0 < p < 1. universe/systems/chance.ts has the same fit on logarithms of its own, that all machines agree on. */
export function probit(p: number): number {
  if (p < 0.02425 || p > 0.97575) {
    const q = Math.sqrt(-2 * Math.log(p < 0.5 ? p : 1 - p));
    const v = (((((-0.007784894002430293 * q - 0.3223964580411365) * q - 2.400758277161838) * q - 2.549732539343734) * q + 4.374664141464968) * q + 2.938163982698783) /
      ((((0.007784695709041462 * q + 0.3224671290700398) * q + 2.445134137142996) * q + 3.754408661907416) * q + 1);
    return p < 0.5 ? v : -v;
  }
  const q = p - 0.5, r = q * q;
  return (((((-39.69683028665376 * r + 220.9460984245205) * r - 275.9285104469687) * r + 138.3577518672690) * r - 30.66479806614716) * r + 2.506628277459239) * q /
    (((((-54.47609879822406 * r + 161.5858368580409) * r - 155.6989798598866) * r + 66.80131188771972) * r - 13.28068155288572) * r + 1);
}
