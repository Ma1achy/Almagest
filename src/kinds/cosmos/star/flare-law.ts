import * as det from '../../../core/math/det';
import { Chance, clamp, smooth } from '../../../universe/systems/chance';
import { steps, window, words, type Moment } from '../../../universe/time/clock';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import { spotsSeen, spotted, type Spot } from '../../../makers/cosmos/magnetism/star/spots';
import type { StarLook } from '../../../makers/cosmos/magnetism/star/look';

export const FLARES = 4;
const TAU = 2 * Math.PI;
// source: ESTIMATE, a corona of 1.5 to 10 million K
export const coronaK = (cover: number) => 1.5e6 * (1 + 6 * Math.sqrt(Math.min(1, cover / .3)));

export interface Flare { at: Vector3; along: Vector3; size: number; share: number }
// source: ESTIMATE, red-dwarf white-light flares (~9500 K)
export const FLARE_K = 9500;
export function flaresAt(look: StarLook, kelvin: number, spots: readonly Spot[], t: Moment): Flare[] {
  const cover = spotted(kelvin, look.day), out: Flare[] = [];
  if (!spots.length) return out;
  for (let k = 0; k < FLARES; k++) {
    const w = window(t, steps(3600 * 3), steps(1800 * k + 137)), [lo, hi] = words(w.number), c = new Chance((lo ^ Math.imul(look.seed, 0x27d4eb2f) ^ (k + 1)) >>> 0, hi);
    // source: ESTIMATE, flare rate per window
    if (c.u(1) > clamp(cover * 6, .001, .9)) continue;
    const s = spots[Math.floor(c.u(2) * Math.min(spots.length, 6))]!, since = (w.share - .5 * c.u(3)) * 10800, left = smooth(0, .1, 1 - w.share), share = left * (since < 0 ? 0 : since < 60 ? since / 60 : det.exp(-(since - 60) / (300 + 600 * c.u(4))));
    if (share < 1e-3) continue;
    const turn = TAU * c.u(5), e: Vector3 = Math.abs(s.at[2]) < .9 ? [-s.at[1], s.at[0], 0] : [0, -s.at[2], s.at[1]], l = Math.sqrt(e[0] ** 2 + e[1] ** 2 + e[2] ** 2), a = e.map(x => x / l) as Vector3, b: Vector3 = [s.at[1] * a[2] - s.at[2] * a[1], s.at[2] * a[0] - s.at[0] * a[2], s.at[0] * a[1] - s.at[1] * a[0]];
    out.push({ at: s.at, along: a.map((x, i) => x * det.cos(turn) + b[i]! * det.sin(turn)) as Vector3, size: clamp(1.4 * s.radius * (.5 + c.u(6)), .004, .16), share });
  }
  return out;
}

export function nextFlare(look: StarLook, kelvin: number, from: Moment, spots: (t: Moment) => readonly Spot[] = t => spotsSeen(look, kelvin, t).spots): { time: Moment; at: Vector3 } | null {
  for (let i = 0; i < 90 * 144; i++) {
    const time = from + steps(600 * i), f = flaresAt(look, kelvin, spots(time), time)[0];
    if (f && f.share > .5) return { time, at: f.at };
  }
  return null;
}
