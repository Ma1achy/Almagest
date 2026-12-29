/**
 * Seeing by something other than the light that is there: a knock and its echoes, or a laser and how long it is away.
 * One question to the scene, the nearest surface along a ray, from the distances the picture has already found. What is sent out,
 * how fast it goes and what a surface sends back differ. The sound's laws come whole from the rock world (air.ts, sound.ts).
 */
import type { Air as BodyAir } from '../photometric/body/air';
import { air as dense, loss } from './air';
import type { NightObs } from './night';
import { STUFF, type Stuff } from './sound';

export type SenseId = 'sound' | 'laser' | 'heat' | 'night';
export interface SenseObs extends NightObs {
  /** The picture by its echoes, by a laser's way there and back, by warmth (heat.ts), or by night vision (night.ts), in place of the light. Unset leaves every picture as it was. */
  sense?: SenseId;
  /** Seconds after the first knock, while the clock stands. */
  senseAt?: number;
  /** Ends of the scale of warmth, C; -12 and 30 without them. */
  senseCold?: number; senseWarm?: number;
  /** The key on the picture. */
  senseLegend?: boolean;
}
export type V3 = [number, number, number];

export const PITCH: V3 = [400, 3000, 20000];
/** Knocks return after this time, s; the memory of an answer falls to a third in MEMORY, its sharp band in FRONT; how wide the listener is, m, which puts many echoes together as it moves. */
export const EVERY = 4, MEMORY = 2.6, FRONT = 0.016, WIDE = 24;
/** What is sent out. `at`: m to the right, ahead, and over the ground there; `t`: s; `e`: strength in each pitch. */
export interface Knock { at: V3; t: number; e: V3 }
/** The listener's own soft knock and three round about: those of the rock world's basin. */
export const KNOCKS: readonly Knock[] = [
  { at: [0.4, 0.3, 0.3], t: 0.02, e: [0.10, 0.12, 0.16] }, { at: [5.2, 8.5, 0.5], t: 0, e: [1, 1, 1] },
  { at: [-9, 27, 0.8], t: -0.75, e: [2, 0.8, 0.4] }, { at: [26, 60, 2], t: -1.6, e: [9, 2.5, 0.5] }];

/** What sound meets in the air of a world: m/s and the share of energy lost, 1/m, in each pitch. */
export interface Medium { sound: number; loss: V3 }
/** Below this pressure, Pa, nothing carries. */
const THIN = 50;
/**
 * The air of a world as sound meets it; null: no air. Heavy air is carbon dioxide (air.ts). Any other is taken as an ideal gas of two
 * atoms a molecule, with the loss of the Earth's air of middling damp (ISO 9613-1, PRIOR).
 */
export function mediumOf(a: BodyAir | undefined): Medium | null {
  if (!a || a.pressurePa < THIN) return null;
  if (a.molarKg > 0.04) { const q = dense(a.temperatureK, a.pressurePa); return { sound: q.sound, loss: PITCH.map(f => 2 * loss(q, f)) as V3 }; }
  const T = a.temperatureK, atm = a.pressurePa / 101325, h = 1 / atm, x = T / 293.15;
  const o = atm * (24 + 4.04e4 * h * (0.02 + h) / (0.391 + h)), n = atm * x ** -0.5 * (9 + 280 * h * Math.exp(-4.17 * (x ** (-1 / 3) - 1)));
  const lost = (f: number) => f * f * (1.84e-11 / atm * Math.sqrt(x) + x ** -2.5 * (0.01275 * Math.exp(-2239.1 / T) / (o + f * f / o) + 0.1068 * Math.exp(-3352 / T) / (n + f * f / n)));
  return { sound: Math.sqrt(1.4 * 8.314462 * T / a.molarKg), loss: PITCH.map(f => 2 * lost(f)) as V3 };
}

/** Share thrown back, bumps at a wave of 1 m, how they shrink. */
export type Skin = [back: number, rough: number, hurst: number];
const skinOf = (s: Stuff, back: number): Skin => [back, s.rough, s.hurst];
/** Broken basalt: what a surface is taken for that does not say what it is. */
export const GROUND: Skin = skinOf(STUFF.basalt!, 0.99);
/** Rock, glass, dust, crystal, silicone, melt: the skins of the rock world's tracer, in its order. A thing's matter names one, from 1 on (engine/matter/matter.wgsl `heard_as`). */
export const SKINS: readonly Skin[] = [GROUND, [0.99, 0.004, 0.9], [0.86, 0.012, 0.6], [0.985, 0.0008, 0.9], [0.85, 0.004, 0.7], [0.985, 0.012, 0.8]];

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/**
 * What comes back from one place, energy in each pitch: `answer` of sense.wgsl, the law of the rock world's tracer. n: outward; ray: from
 * the listener, `back` m long; to: to the knock, m. `hidden`: something stands between, and low notes bend round it.
 */
export function answer(m: Medium, skin: Skin, e: V3, n: V3, ray: V3, back: number, to: V3, hidden: boolean): V3 {
  const dist = Math.hypot(...to);
  if (dist < 0.02) return [0, 0, 0];
  const w = to.map(v => v / dist) as V3, nl = dot(n, w), nv = Math.max(-dot(n, ray), 0.03), d = dot(ray, n), refl = ray.map((v, i) => v - 2 * d * n[i]!) as V3;
  const pass = nl <= 0 ? [0.10, 0.004, 0] : hidden ? [0.22, 0.02, 0.0005] : [1, 1, 1];
  return PITCH.map((f, b) => {
    const wave = m.sound / f, h = skin[1] * Math.min(wave, 1) ** skin[2], x = 4 * Math.PI * h * 0.5 * (Math.max(nl, 0.05) + nv) / wave, coh = Math.exp(-x * x);
    const sharp = Math.min(6 / wave, 900), lobe = coh * (sharp + 2) / (2 * Math.PI) * Math.max(dot(refl, w), 0) ** sharp, rough = Math.max(1 - coh, 0.04) / Math.PI;
    return e[b]! * pass[b]! * skin[0] * (rough * Math.max(nl, 0.05) + Math.min(lobe, 40) * Math.max(nl, 0)) / Math.max(dist * dist, 0.05) * Math.exp(-m.loss[b]! * (dist + back));
  }) as V3;
}
/** Seconds from the knock until its answer is heard. */
export const due = (m: Medium, out: number, back: number) => (out + back) / m.sound;
/**
 * How strongly an answer that is `late` s behind its knock at `t` stands on the picture at `at`: the sharp band as it comes, then its
 * memory. `running`: the knocks return every EVERY seconds, and what earlier ones left is still there.
 */
export function stands(at: number, t: number, late: number, running: boolean): number {
  const age = at - t - late;
  if (!running) return age < 0 ? 0 : 14 * Math.exp(-age / FRONT) + Math.exp(-age / MEMORY);
  const since = age - Math.floor(age / EVERY) * EVERY;
  return 14 * Math.exp(-since / FRONT) + Math.exp(-since / MEMORY) / (1 - Math.exp(-EVERY / MEMORY));
}

/** Decibels shown. */
export const SPAN = 48;
export const KEY: V3[] = [[.80, .30, .12], [.34, .50, .30], [.08, .30, .72]];
export const WEIGH: V3 = [.55, 1, 1.7];
export const srgb = (x: number) => { const v = Math.min(1, Math.max(0, x)); return v < .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055; };
/** Energy in the three pitches as a colour, which is a key and not light: rust for 400 Hz, green-white for 3 kHz, blue for 20 kHz. */
export function keyed(heard: V3, span = SPAN): V3 {
  const e = heard.map((v, b) => v * WEIGH[b]!), L = e[0]! + e[1]! + e[2]!, db = 10 * Math.log10(Math.max(L, 1e-12)), y = Math.min(1.15, Math.max(0, (db + span) / span)) ** 2.2;
  const hue = [0, 1, 2].map(c => e.reduce((a, v, b) => a + v * KEY[b]![c]!, 0) / Math.max(L, 1e-20)), most = Math.max(...hue, 1e-20), wash = .55 * Math.min(1, Math.max(0, y - .55));
  return hue.map(v => srgb(y * (v / most * (1 - wash) + wash))) as V3;
}
/** Deviation, pixels, of the bell a pitch is blurred with: the smallest angle a listener this wide tells apart. */
export const blurOf = (m: Medium, b: number, focalPx: number) => 1.22 * m.sound / PITCH[b]! / WIDE * focalPx / 2.35;

/** The laser's scale, m: three decades from the one the eye's height over the ground lies in. */
export function reach(highM: number): [near: number, far: number] { const near = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(highM, 1)) + 1e-9)); return [near, 1e3 * near]; }
/** Near to far. */
export const RAMP: V3[] = [[.98, .95, .80], [.98, .72, .32], [.85, .33, .30], [.47, .18, .52], [.16, .16, .45], [.05, .09, .20]];
export function depthColour(t: number): V3 { const x = Math.min(1, Math.max(0, t)) * (RAMP.length - 1), i = Math.min(RAMP.length - 2, Math.floor(x)), f = x - i; return RAMP[i]!.map((v, c) => v + (RAMP[i + 1]![c]! - v) * f) as V3; }
