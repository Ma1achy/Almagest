/**
 * The skin of a stem, by rule: furrows that run along, split and join and are broken into plates; flutes above uneven roots; bark in large blotches, never evenly
 * strewn. Laws and numbers: photo-real/src/plant.rs `bark` and `stem` (cloud/photo-real a27722a7e). `t`: angle round the stem, `l`: way up it, `w`: its half width, m.
 */
import { noise, sat, smooth } from './kit';

/** Their noise has a spread of 0.27 where the engine's has 1. */
const gn = (x: number, y: number, z: number, s: number) => 0.27 * noise(x, y, z, s);
const fbm = (x: number, y: number, z: number, h: number, s: number) => { let o = 0; for (let k = 0, a = 1, l = 1; k < 5; k++, a *= h, l *= 2) o += a * gn(x * l, y * l, z * l, s + k); return o; };

/** `d`: relief, m, out of the stem; the rest 0 to 1: in a furrow, silver or crusted bark, moss. */
export interface Skin { d: number; furrow: number; crust: number; moss: number }
export function bark(t: number, l: number, w: number, deep: number, s: number): { d: number; furrow: number } {
  const c = Math.cos(t) * w, e = Math.sin(t) * w, q = (sc: number, k: number) => gn(c / sc, e / sc, l / (sc * 5.5) + 0.35 * gn(c / sc * 0.7, e / sc * 0.7, l / sc * 0.4, s + 9), s + k);
  const line = 1 - Math.min(1, Math.abs(q(0.028, 1)) * 2 + 0.5 * Math.abs(q(0.013, 2)));
  // Short breaks across the ridges make plates of them.
  const across = smooth(0.8, 0.97, 1 - 1.6 * Math.abs(gn(c / 0.05, e / 0.05, l / 0.055, s + 6))) * smooth(0, 0.3, gn(c / 0.09, e / 0.09, l / 0.12, s + 7)), r = Math.max(line, 0.9 * across);
  const cut = Math.max(0.02 * smooth(0.35, 0.95, line), 0.013 * across) * deep;
  return { d: -cut + 0.003 * deep * gn(c / 0.03, e / 0.03, l / 0.02, s + 3) + 0.0016 * gn(c / 0.012, e / 0.012, l / 0.03, s + 4), furrow: smooth(0.35, 0.95, r) * deep };
}
/** Factor on the half width of a stem at height z: slow swellings, and flutes that run up from the roots at the angles `toes`, each as far as it is strong. */
export function flutes(t: number, z: number, toes: readonly { a: number; k: number }[], s: number): number {
  let run = 0;
  for (const toe of toes) { let e = (t - toe.a - 0.14 * noise(z / 0.9, toe.a * 9, 0.5, s + 31)) % (2 * Math.PI); if (e > Math.PI) e -= 2 * Math.PI; else if (e < -Math.PI) e += 2 * Math.PI; run += Math.exp(-((e / 0.27) ** 2)) * (0.3 + toe.k) * Math.exp(-Math.max(z, 0) / (1.2 + 4 * toe.k)); }
  return 1 + 0.1 * run + 0.045 * gn(Math.cos(t) * 2.4, Math.sin(t) * 2.4, z / 2.2, s + 32) + 0.05 * gn(Math.cos(t) * 1.3, Math.sin(t) * 1.3, z / 1.4, s + 4);
}
/** What grows and crusts on the bark: green low down and on one side, silver patches higher. `damp`: how much moss this kind bears. */
export function blotches(t: number, z: number, furrow: number, damp: number, s: number): { crust: number; moss: number } {
  const x = Math.cos(t), y = Math.sin(t), big = fbm(x * 1.3, y * 1.3, z / 1.1, 0.6, s + 33), two = fbm(x * 2.1 + 5, y * 2.1, z / 0.6, 0.62, s + 34);
  const green = smooth(1.6, 0, z) * smooth(-0.3, 0.5, x + 0.7 * gn(x * 3, y * 3, z * 1.8, s + 8)) + 0.25 * smooth(0.2, 0.6, gn(x * 1.4, y * 1.4, z * 0.84, s + 9)) + 0.65 * smooth(0.12, 0.3, 0.25 * x - two);
  return { crust: 0.75 * smooth(0.02, 0.14, big) * (1 - 0.6 * furrow), moss: sat(green) * sat(2.5 * damp) };
}
