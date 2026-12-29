// What a surface does with a sound, what an ear can tell apart, and the keys of the sound view. One set of laws for air, water and rock.
import { type Air, loss } from './air.ts';
/** A stuff as sound meets it: kg/m3, m/s; bumps: rms height, m, at wavelengths near 1 m, and how fast they shrink with size (height ~ size^hurst). */
export interface Stuff { rho: number; c: number; rough: number; hurst: number }
export const STUFF: Record<string, Stuff> = { basalt: { rho: 2900, c: 5600, rough: 0.08, hurst: 0.7 }, glass: { rho: 2700, c: 5700, rough: 0.002, hurst: 0.8 }, dust: { rho: 1300, c: 420, rough: 0.012, hurst: 0.6 }, crystal: { rho: 2650, c: 5900, rough: 0.0008, hurst: 0.9 }, silicone: { rho: 1080, c: 1010, rough: 0.004, hurst: 0.7 }, melt: { rho: 2650, c: 2600, rough: 0.01, hurst: 0.8 } };
/** Share of energy thrown back at square on; `cos` lowers it at a slant (fluid against fluid; rock's own shear is left out). */
export function throws(a: { rho: number; sound: number }, s: { rho: number; c: number }, cos = 1): number { const z1 = a.rho * a.sound, z2 = s.rho * s.c, sin2 = (s.c / a.sound) ** 2 * (1 - cos * cos); if (sin2 >= 1) return 1; const ct = Math.sqrt(1 - sin2), r = (z2 * cos - z1 * ct) / (z2 * cos + z1 * ct); return r * r; }
/** Share of the echo that leaves in the mirror direction: exp(-(2 k h cos)^2), h the bumps of up to one wave (Rayleigh; Ogilvy). */
export const mirror = (s: Stuff, wave: number, cos: number): number => { const h = s.rough * Math.min(1, wave) ** s.hurst; return Math.exp(-((4 * Math.PI * h * cos / wave) ** 2)); };
/** Smallest angle that can be told apart by a listener `wide` metres across. */
export const sharp = (q: { sound: number }, f: number, wide: number): number => 1.22 * q.sound / f / wide;
/** Loudness left of a sound after a way there and back: spreading from the source, and the air's loss. Energy, per unit sent. */
export const left = (q: Air, f: number, out: number, back: number): number => Math.exp(-2 * loss(q, f) * (out + back)) / (4 * Math.PI * out * out);
/** Pitch shift of an echo from something that comes on at v m/s. */
export const shift = (q: { sound: number }, v: number): number => (q.sound + v) / (q.sound - v);
/** When an echo is heard, s after the knock. */
export const late = (q: { sound: number }, out: number, back: number): number => (out + back) / q.sound;
