import { cos, exp, pow, sin } from '../../../../core/math/det';
import { Rand, basis, hash4, len, noise, scale, shown, smooth, sub, type Vector3 } from '../core.ts';
import { craterAngle, footOf } from '../../terrain/craters-stamp';
import { PER_GYR } from '../../terrain/craters-law';
import { regolith, stoneLife } from '../../terrain/history/laws';
import type { Crater } from './craters.ts';
import type { World } from '../worlds.ts';
import type { Bump } from './height-parts.ts';

// source: Moore 1970, some 300 tracks of blocks on the pictures of Lunar Orbiter; Arvidson et al. 1975, on slopes they fill by 5 (+-3) cm in a million years, so those to be seen came down in the last tens of millions, off walls of any age that are still steep.
// source: ESTIMATE, blocks of 2 to 13 m, one to 400 m of rim, sunk in by a tenth of their width
const APART_M = 400, LEAST_M = 2, MOST_M = 13, SMALLEST_M = 250, SUNK = 0.1;
// source: LROC NAC M139802338L, the furrows of Menelaus bend by some ten metres on their way
const WINDS_M = 25;
export const track = { h: 0, block: 0, dug: 0 };

export function tracksAt(craters: readonly Crater[], p: Vector3, texel: number): void {
  track.h = 0; track.block = 0; track.dug = 0;
  if (texel > MOST_M / 2) return;
  let k: Crater | undefined, far = 0;
  for (const other of craters) {
    if (other.R < 40) break;
    const r = len(sub(p, other.c)) / other.R;
    if (r < 1.15 && other.left > 0.35) { k = other; far = r; }
  }
  if (!k || k.R < SMALLEST_M || far > 1 || far < 0.2 || k.fill > 0.5) return;
  const way = sub(p, k.c);
  const cells = Math.floor(2 * Math.PI * k.R / APART_M), at = craterAngle(k, way) / (2 * Math.PI) * cells;
  for (let j = Math.floor(at - 0.5); j <= Math.floor(at + 0.5); j++) {
    const cell = ((j % cells) + cells) % cells, r = new Rand(hash4(cell, k.id | 0, 17, 5));
    // source: OURS, few blocks are great: their number falls with the third power of their width
    const wide = Math.min(MOST_M, LEAST_M * pow(1 - r.u(), -1 / 3)), seen = shown(wide, texel), middle = j + 0.2 + 0.6 * r.u();
    const beside = (at - middle) / cells * 2 * Math.PI * far * k.R / wide;
    if (seen <= 0 || Math.abs(beside) > 4 + WINDS_M / wide) continue;
    const from = 0.97 - 0.25 * r.u(), stop = r.u(), to = k.complex > 0.5 && stop < 0.7 ? footOf(k, way) + 0.03 * r.u() : Math.max(0.25, from - 0.1 - 0.5 * stop * k.left), leaps = r.u();
    if (far > from + 2 * wide / k.R || far < to - 2 * wide / k.R) continue;
    const along = (far - to) * k.R / wide, downM = along * wide;
    const sway = 0.7 * noise(along / 22, cell * 0.37, 0.5, k.id | 0) + (9 * noise(downM / 260, cell * 0.61, 2.5, k.id | 0) + 2 * noise(downM / 60, cell * 0.43, 3.5, k.id | 0)) * smooth(0, 120, downM) / wide;
    const on = smooth(-1.3, 0.5, noise(downM / 45, cell * 0.29, 4.5, k.id | 0) + 0.5 * noise(downM / 13, cell * 0.53, 5.5, k.id | 0));
    const aside = beside - sway, q = Math.abs(aside);
    if (q > 1.6) continue;
    // source: LROC NAC M139802338L, Menelaus: some blocks plough a furrow, others leap and leave a chain of pits three of their widths apart
    const pit = 0.5 + 0.5 * cos(2 * along + 2 * sin(0.62 * along + cell)), leap = 0.7 * (1 - leaps) + (0.6 * (1 - leaps) + 1.5 * leaps) * pit * pit;
    const cut = 0.28 * leap * smooth(0.45, 0.65, q) * smooth(1.3, 0.75, q) - smooth(0.55, 0.2, q) * leap;
    track.h += on * seen * SUNK * wide * cut * smooth(0, 0.6, along) * smooth(from, from - 4 * wide / k.R, far);
    // source: LROC NAC M139802338L, the furrows of Menelaus are brighter than the ground beside them
    track.dug = Math.max(track.dug, on * seen * (0.25 + 0.75 * pit) * smooth(1.6, 0.2, q) * smooth(0, 1, along) * smooth(from, from - 4 * wide / k.R, far));
    const out = Math.hypot(along, aside) * (1.9 + 0.35 * noise(along * 2.1, aside * 2.1, cell, 11));
    if (out < 1) track.block = Math.max(track.block, seen * 0.72 * wide * Math.sqrt(1 - out * out * out * out));
  }
}

export const THROWN_M = 1;
export function thrownBlocks(w: World, craters: readonly Crater[], c: Vector3, rad: number, texel: number, out: Bump[]): void {
  const soilM = regolith(w.age * 1e9, 1);
  for (const k of craters) {
    if (k.R < 30) break;
    // source: Bart and Melosh 2007, the greatest block that a first impact throws out is .29 D^(2/3) wide, both in m; ESTIMATE of their number falling with the 2.8th power of their width, and of how they thin out with the distance
    const most = 0.29 * pow(2 * k.R, 2 / 3), years = k.n1 / PER_GYR * 1e9, away = len(sub(k.c, c));
    if (most < THROWN_M || k.depth < soilM || k.fill > 0.5 || away > rad + 4 * k.R) continue;
    const [e, n] = basis(scale(k.c, 1 / len(k.c))), d = sub(c, k.c), x0 = d[0] * e[0] + d[1] * e[1] + d[2] * e[2], y0 = d[0] * n[0] + d[1] * n[1] + d[2] * n[2], R = len(k.c);
    for (let D = THROWN_M; D < most; D *= 2) {
      if (D < texel / 2) continue;
      const left = exp(-years / stoneLife(D, 1)), number = (pow(most / D, 2.8) - Math.max(1, pow(most / (2 * D), 2.8))) * left;
      if (number <= 0) continue;
      const side = Math.max(12 * D, 0.1 * k.R), from = (v: number) => Math.floor((v - rad - D) / side), to = (v: number) => Math.floor((v + rad + D) / side), edge = Math.ceil(4 * k.R / side);
      for (let j = Math.max(from(y0), -edge); j <= Math.min(to(y0), edge); j++) for (let i = Math.max(from(x0), -edge); i <= Math.min(to(x0), edge); i++) {
        const far = Math.hypot(i + 0.5, j + 0.5) * side / k.R;
        if (far > 4) continue;
        const r = new Rand(hash4(i, j, k.id | 0, 71 + Math.round(D)));
        for (let q = r.poisson(number * side * side / (4.2 * k.R * k.R) * (far < 0.6 ? 0.25 : far < 0.9 ? 0.6 : pow(Math.max(far, 1), -3.5))); q > 0; q--) {
          const x = (i + r.u()) * side, y = (j + r.u()) * side, width = Math.min(most, D * pow(1 - r.u() * (1 - pow(2, -2.8)), -1 / 2.8));
          const p: Vector3 = [0, 1, 2].map(a => k.c[a]! + x * e[a]! + y * n[a]!) as Vector3, l = R / len(p);
          out.push({ p: scale(p, l), r: width / 2, h: width * (0.45 + 0.3 * r.u()), id: hash4(r.s, 5, 6, 7), thrown: true });
        }
      }
    }
  }
}

// source: LROC NAC M139802338L, half a metre a pixel: 434 bright dots on 300 m of the belt in Menelaus, a third of them a metre wide and more
const FEWER = 1.3;
export function fallenBlocks(craters: readonly Crater[], c: Vector3, rad: number, texel: number, out: Bump[]): void {
  for (const k of craters) {
    if (k.R < 4000) break;
    const away = sub(c, k.c), far = len(away), L = footOf(k, away) * k.R;
    if (k.complex < 0.5 || k.fill > 0.3 || Math.abs(far - L) > rad + 240) continue;
    // source: LROC NAC M139802338L, the belt in Menelaus holds nearly one block over a metre for every metre of its length; ESTIMATE that it thins out as the wall wears over some billion years
    const each = 0.8 * exp(-k.n1 / PER_GYR), cells = Math.ceil(2 * Math.PI * L / 40), at = craterAngle(k, away) / (2 * Math.PI) * cells, reach = Math.ceil((rad + 240) / 40) + 1;
    if (each < 0.01) continue;
    const up = scale(k.c, 1 / len(k.c)), e = Math.hypot(up[0], up[1]) || 1, east: Vector3 = [-up[1] / e, up[0] / e, 0], north: Vector3 = [-up[2] * up[0] / e, -up[2] * up[1] / e, e], R = len(k.c);
    for (let j = Math.floor(at - reach); j <= at + reach; j++) {
      // source: OURS, crowded in one place and bare in the next, and one in the mean: the noise spreads by .87 about its middle
      const cell = ((j % cells) + cells) % cells, here = exp(0.8 * noise(cell / 6, 0.5, 0.5, k.id | 0) - 0.24);
      for (let D = THROWN_M / 2; D < 16; D *= 2) {
        if (D < texel / 2) continue;
        const r = new Rand(hash4(cell, Math.round(D), k.id | 0, 91));
        for (let q = r.poisson(40 * each * here * (D < THROWN_M ? pow(D, -FEWER) - 1 : pow(D, -2.8) - pow(2 * D, -2.8))); q > 0; q--) {
          const a = (cell + r.u()) / cells * 2 * Math.PI, way = [0, 1, 2].map(i => cos(a) * east[i]! + sin(a) * north[i]!) as Vector3, d = footOf(k, scale(way, k.R)) * k.R + 20 * (r.u() + r.u() + r.u() - 1.3), width = D * pow(1 - r.u() * (1 - pow(2, -2.8)), -1 / 2.8);
          const p: Vector3 = [0, 1, 2].map(i => k.c[i]! + d * way[i]!) as Vector3;
          out.push({ p: scale(p, R / len(p)), r: width / 2, h: width * (0.45 + 0.3 * r.u()), id: hash4(r.s, 5, 6, 8), thrown: true });
        }
      }
    }
  }
}
