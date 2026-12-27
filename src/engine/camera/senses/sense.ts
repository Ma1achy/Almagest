import type { Air as BodyAir } from '../../worlds/air';
import { gasLaw } from '../../sound/medium';
import type { NightObs } from './night/palette';
import { STUFF, type Stuff } from './sound';

export type SenseId = 'sound' | 'laser' | 'heat' | 'night';
export interface SenseObs extends NightObs {
  sense?: SenseId;
  /** Seconds after the first knock, while the clock stands. */
  senseAt?: number;
  /** Ends of the scale of warmth, C; -12 and 30 without them. */
  senseCold?: number; senseWarm?: number;
  senseLegend?: boolean;
}
export type Vector3 = [number, number, number];

export const PITCH: Vector3 = [400, 3000, 20000];
/** Knocks return after this time, s; the memory of an answer falls to a third in MEMORY, its sharp band in FRONT; how wide the listener is, m, which puts many echoes together as it moves. */
export const EVERY = 4, MEMORY = 2.6, FRONT = 0.016, WIDE = 24;
/** What is sent out. `at`: m to the right, ahead, and over the ground there; `t`: s; `e`: strength in each pitch. */
export interface Knock { at: Vector3; t: number; e: Vector3 }
export const KNOCKS: readonly Knock[] = [
  { at: [0.4, 0.3, 0.3], t: 0.02, e: [0.10, 0.12, 0.16] }, { at: [5.2, 8.5, 0.5], t: 0, e: [1, 1, 1] },
  { at: [-9, 27, 0.8], t: -0.75, e: [2, 0.8, 0.4] }, { at: [26, 60, 2], t: -1.6, e: [9, 2.5, 0.5] }];

/** What sound meets in the air of a world: m/s and the share of energy lost, 1/m, in each pitch. */
export interface Medium { sound: number; loss: Vector3 }
export function mediumOf(a: BodyAir | undefined): Medium | null {
  const law = a ? gasLaw(a) : null;
  return law && { sound: law.soundMps, loss: PITCH.map(f => 2 * law.lossPerM(f)) as Vector3 };
}

export type Skin = [back: number, rough: number, hurst: number];
const skinOf = (s: Stuff, back: number): Skin => [back, s.rough, s.hurst];
export const GROUND: Skin = skinOf(STUFF.basalt!, 0.99);
export const SKINS: readonly Skin[] = [GROUND, [0.99, 0.004, 0.9], [0.86, 0.012, 0.6], [0.985, 0.0008, 0.9], [0.85, 0.004, 0.7], [0.985, 0.012, 0.8]];

const dot = (a: Vector3, b: Vector3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export function answer(m: Medium, skin: Skin, e: Vector3, n: Vector3, ray: Vector3, back: number, to: Vector3, hidden: boolean): Vector3 {
  const dist = Math.hypot(...to);
  if (dist < 0.02) return [0, 0, 0];
  const w = to.map(v => v / dist) as Vector3, nl = dot(n, w), nv = Math.max(-dot(n, ray), 0.03), d = dot(ray, n), refl = ray.map((v, i) => v - 2 * d * n[i]!) as Vector3;
  const pass = nl <= 0 ? [0.10, 0.004, 0] : hidden ? [0.22, 0.02, 0.0005] : [1, 1, 1];
  return PITCH.map((f, b) => {
    const wave = m.sound / f, h = skin[1] * Math.min(wave, 1) ** skin[2], x = 4 * Math.PI * h * 0.5 * (Math.max(nl, 0.05) + nv) / wave, coh = Math.exp(-x * x);
    const sharp = Math.min(6 / wave, 900), lobe = coh * (sharp + 2) / (2 * Math.PI) * Math.max(dot(refl, w), 0) ** sharp, rough = Math.max(1 - coh, 0.04) / Math.PI;
    return e[b]! * pass[b]! * skin[0] * (rough * Math.max(nl, 0.05) + Math.min(lobe, 40) * Math.max(nl, 0)) / Math.max(dist * dist, 0.05) * Math.exp(-m.loss[b]! * (dist + back));
  }) as Vector3;
}
/** Seconds from the knock until its answer is heard. */
export const due = (m: Medium, out: number, back: number) => (out + back) / m.sound;
export function stands(at: number, t: number, late: number, running: boolean): number {
  const age = at - t - late;
  if (!running) return age < 0 ? 0 : 14 * Math.exp(-age / FRONT) + Math.exp(-age / MEMORY);
  const since = age - Math.floor(age / EVERY) * EVERY;
  return 14 * Math.exp(-since / FRONT) + Math.exp(-since / MEMORY) / (1 - Math.exp(-EVERY / MEMORY));
}

/** Decibels shown. */
export const SPAN = 48;
export const KEY: Vector3[] = [[.80, .30, .12], [.34, .50, .30], [.08, .30, .72]];
export const WEIGH: Vector3 = [.55, 1, 1.7];
export const srgb = (x: number) => { const v = Math.min(1, Math.max(0, x)); return v < .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055; };
export function keyed(heard: Vector3, span = SPAN): Vector3 {
  const e = heard.map((v, b) => v * WEIGH[b]!), L = e[0]! + e[1]! + e[2]!, db = 10 * Math.log10(Math.max(L, 1e-12)), y = Math.min(1.15, Math.max(0, (db + span) / span)) ** 2.2;
  const hue = [0, 1, 2].map(c => e.reduce((a, v, b) => a + v * KEY[b]![c]!, 0) / Math.max(L, 1e-20)), most = Math.max(...hue, 1e-20), wash = .55 * Math.min(1, Math.max(0, y - .55));
  return hue.map(v => srgb(y * (v / most * (1 - wash) + wash))) as Vector3;
}
/** Deviation, pixels, of the bell a pitch is blurred with: the smallest angle a listener this wide tells apart. */
export const blurOf = (m: Medium, b: number, focalPx: number) => 1.22 * m.sound / PITCH[b]! / WIDE * focalPx / 2.35;

/** The laser's scale, m: three decades from the one the eye's height over the ground lies in. */
export function reach(highM: number): [near: number, far: number] { const near = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(highM, 1)) + 1e-9)); return [near, 1e3 * near]; }
export const RAMP: Vector3[] = [[.98, .95, .80], [.98, .72, .32], [.85, .33, .30], [.47, .18, .52], [.16, .16, .45], [.05, .09, .20]];
export function depthColour(t: number): Vector3 { const x = Math.min(1, Math.max(0, t)) * (RAMP.length - 1), i = Math.min(RAMP.length - 2, Math.floor(x)), f = x - i; return RAMP[i]!.map((v, c) => v + (RAMP[i + 1]![c]! - v) * f) as Vector3; }
