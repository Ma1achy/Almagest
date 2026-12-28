// source: branches backup/asymmetry and cloud/galaxy-real
import { randF32 } from '../../../../../core/random/rng';
import { STREAM_PHOTO_VARIATION } from '../../../../../universe/stream/names';
import { gamerNoise } from '../../dust/gamer';
import { SCENE_RD } from '../../../../../core/math/dynamics-units';
import { smoothstep01 } from '../../../../../core/math/smooth';
import type { ArmVariation, GalaxyStructureContext } from '../../../subsystems/galaxy-field';
import type { ProceduralGalaxyParams } from '../../../types';

/**
 * Middle and spread at 1, and the most a draw may reach at any setting. Distributions, not galaxies: Rix & Zaritsky 1995 and Zaritsky+2013 (m = 1),
 * Garcia-Ruiz+2002 (warps), Savchenko & Reshetnikov 2013 (pitch, strength from arm to arm), Kruk+2017 (bars off centre), all as
 * collected in backup/asymmetry and cloud/galaxy-real [SECONDHAND]. A: assumed, no measurement found.
 */
export const UNEVEN = {
  lopsided: [.05, .8, .45],
  winding: [1, 1, 5],
  warped: .5, warpDegrees: [1, 6],
  pitch: [.1, .2],
  // source: ESTIMATE (run in ln, kpc)
  strength: [.12, .25], run: [.38, 5],
  width: [.12, .2],
  // source: ESTIMATE
  gaps: 1, gapKpc: [.6, 1.8],
  forks: .5, fork: [.45, .8],
  /** Bar off the disc's centre, kpc: only in light, late discs. */
  offset: [.25, .5, 1.5],
  // source: ESTIMATE (kpc max, kpc patch size)
  torn: [.6, .09, 1.6],
} as const;

const ID = 8200;
const draw = (seed: number, id: number, lane = 0) => randF32(seed, STREAM_PHOTO_VARIATION, ID + id, lane);
const normal = (seed: number, id: number, lane = 1) => Math.max(-2.5, Math.min(2.5, Math.sqrt(-2 * Math.log(Math.max(1e-7, draw(seed, id, lane)))) * Math.cos(2 * Math.PI * draw(seed, id, lane + 1))));

export const unevenScale = (p: ProceduralGalaxyParams) => p.scaffoldOnly || (p.localBubble ?? 0) > 0 ? 0 : Math.max(0, Math.min(3, p.uneven ?? 0));

export function unevenParams(p: ProceduralGalaxyParams): ProceduralGalaxyParams {
  const s = unevenScale(p);
  if (!s) return p;
  const seed = p.seed >>> 0, [lo, hi] = UNEVEN.warpDegrees;
  const angle = draw(seed, 9) < UNEVEN.warped ? lo + (hi - lo) * draw(seed, 10) : 0;
  const slope = s * Math.tan(angle * Math.PI / 180) / (2 * SCENE_RD);
  return slope > (p.warpStrength ?? 0) ? { ...p, warpStrength: slope, warpAngleDeg: p.warpStrength ? p.warpAngleDeg : 360 * draw(seed, 11) } : p;
}

export function unevenArms(p: ProceduralGalaxyParams, arms: ArmVariation[]): void {
  const s = unevenScale(p);
  if (!s) return;
  const seed = p.seed >>> 0, many = smoothstep01(2, 3, p.arms), sigma = UNEVEN.pitch[0] + many * (UNEVEN.pitch[1] - UNEVEN.pitch[0]);
  const z = arms.map((_, k) => normal(seed, 20 + k)), mean = z.reduce((a, b) => a + b, 0) / arms.length;
  arms.forEach((a, k) => {
    a.pitchMult *= Math.exp(Math.max(-.5, Math.min(.5, s * sigma * (z[k]! - (arms.length > 1 ? mean : 0)))));
    a.phase += Math.max(-.5, Math.min(.5, .5 * s * sigma * normal(seed, 30 + k)));
  });
}

export const UNEVEN_R = 192, UNEVEN_PHI = 384, UNEVEN_REACH = 8;
export interface UnevenTable {
  cells: Float32Array;
  shift: Float32Array;
}

const along = (x: number, seed: number, id: number) => gamerNoise(x + 17.3 * (id + 1), .5 + (seed % 977) * .37, id + .5) / .2863;

export function unevenTable(ctx: GalaxyStructureContext, layerKpc: (kpc: number) => number, armAngle: (ctx: GalaxyStructureContext, arm: number, r: number) => number): UnevenTable | null {
  const p = ctx.params, s = unevenScale(p);
  if (!s || ctx.wEllip > .95) return null;
  const seed = p.seed >>> 0, k = ctx.units.kpcPerUnit, nR = UNEVEN_R, nF = UNEVEN_PHI, turn = 2 * Math.PI, d1 = SCENE_RD;
  const cells = new Float32Array(4 * nR * nF), shift = new Float32Array(2 * nR), n = ctx.arms.length;
  const A = Math.min(UNEVEN.lopsided[2], UNEVEN.lopsided[0] * Math.exp(UNEVEN.lopsided[1] * normal(seed, 1)) * (1 + .4 * ctx.wFlocc)), amp = Math.min(1, 2 * s * A), phi1 = turn * draw(seed, 5);
  const wind = (draw(seed, 6) < .7 ? ctx.winding : -ctx.winding) * Math.min(UNEVEN.winding[2], UNEVEN.winding[0] * Math.exp(UNEVEN.winding[1] * normal(seed, 7)));
  const many = smoothstep01(2, 3, p.arms), body = Math.min(1, p.arms) * smoothstep01(0, .3, p.armStrength) * (1 - .75 * ctx.wFlocc), sin = Math.sin(Math.atan(ctx.tanPitch));
  const start = Math.max(.18, ctx.wBar * p.barLen), light = 1 - smoothstep01(9.6, 10.5, Math.log10(Math.max(1, p.intrinsicLum1e6LsunR * 2e6)));
  const sigma = UNEVEN.strength[0] + many * (UNEVEN.strength[1] - UNEVEN.strength[0]);
  const arms = ctx.arms.map((_, a) => {
    const id = 100 + 40 * a, gaps: [number, number][] = [], reach = 4 / sin * d1 * k;
    for (let g = 0; g < 4; g++) if (draw(seed, id + 10 + g) < .25 * UNEVEN.gaps * s) gaps.push([reach * (.15 + .8 * draw(seed, id + 14 + g)), .5 * (UNEVEN.gapKpc[0] + (UNEVEN.gapKpc[1] - UNEVEN.gapKpc[0]) * draw(seed, id + 18 + g))]);
    return { id, own: s * sigma * normal(seed, id), wide: s * UNEVEN.width[0] * normal(seed, id + 2), end: Math.exp(.18 * s * normal(seed, id + 4)), gaps };
  });
  const forks = ctx.armBranches.filter((b, i) => b.parentArmIdx < Math.max(1, p.arms) && draw(seed, 60 + i) < .5 * UNEVEN.forks * s)
    .map((b, i) => ({ ...b, gain: Math.min(1, s) * (UNEVEN.fork[0] + (UNEVEN.fork[1] - UNEVEN.fork[0]) * draw(seed, 70 + i)) }));
  const off = Math.min(UNEVEN.offset[2], s * UNEVEN.offset[0] * Math.exp(UNEVEN.offset[1] * normal(seed, 15))) * light * ctx.wBar / k + .06 * amp;
  const offAt = phi1 + .5 * normal(seed, 17);
  const [torn, tornMost, patch] = UNEVEN.torn, tear = Math.min(1.4, s) * torn;
  const centre = new Float64Array(n), gain = new Float64Array(n), width = new Float64Array(n);
  const forkAt = new Float64Array(forks.length), forkGain = new Float64Array(forks.length);
  const row = new Float64Array(4 * nF);
  for (let i = 0; i < nR; i++) {
    const r = UNEVEN_REACH * (i + .5) / nR, kpc = r * k, length = kpc / sin, t = r / d1;
    const lop = amp * smoothstep01(1, 3, t) + .25 * amp * Math.max(0, t - 4) / 2, phase = phi1 + wind * Math.log(Math.max(1, t));
    const shown = body * smoothstep01(.8 * start, start + .2, r) * (1 - smoothstep01(5.5 * d1, 8 * d1, r));
    for (let a = 0; a < n; a++) {
      const arm = arms[a]!;
      centre[a] = armAngle(ctx, a, r);
      width[a] = Math.exp(arm.wide + s * UNEVEN.width[1] * along(length / 3.2, seed, arm.id + 1));
      let ln = arm.own + s * UNEVEN.run[0] * along(length / UNEVEN.run[1], seed, arm.id);
      for (const [at, half] of arm.gaps) ln -= 1.6 * Math.exp(-.5 * ((length - at) / half) ** 2);
      ln -= 1.2 * Math.min(1, s) * smoothstep01(3.6 * d1 * arm.end, 4.6 * d1 * arm.end, r);
      gain[a] = Math.exp(Math.max(-2, Math.min(1, ln)));
    }
    forks.forEach((f, b) => {
      const u = Math.log(Math.max(r / f.rFork, 1));
      forkAt[b] = (f.forkPhase ?? 0) + ctx.winding * (u / Math.max(f.tanPitchBranch, .12) + .045 * Math.sin(3.4 * u + f.wigglePhase) * smoothstep01(0, .22, u));
      forkGain[b] = f.gain * smoothstep01(f.rFork, f.rFork + .2, r) * (1 - smoothstep01(f.rMax - .2, f.rMax + .15, r));
    });
    const sums = [0, 0, 0], height = layerKpc(kpc), up = Math.min(tornMost, tear * height) / k;
    for (let j = 0; j < nF; j++) {
      const phi = turn * (j + .5) / nF, m1 = Math.cos(phi - phase);
      let arm = 0;
      for (let a = 0; a < n; a++) {
        let x = phi - centre[a]!; x -= turn * Math.round(x / turn);
        const wide = Math.min(.9 / kpc / sin, .45 * Math.PI / n);
        const near = Math.exp(-.5 * (x / wide) ** 2), core = Math.exp(-.5 * (x / (wide * width[a]!)) ** 2);
        arm += near * (gain[a]! - 1) + .5 * (core - near) * gain[a]!;
      }
      for (let b = 0; b < forks.length; b++) {
        let x = phi - forkAt[b]!; x -= turn * Math.round(x / turn);
        arm += forkGain[b]! * Math.exp(-.5 * (x / Math.min(.45 / kpc / sin, .3 * Math.PI / n)) ** 2);
      }
      const x = kpc * Math.cos(phi) / patch, y = kpc * Math.sin(phi) / patch, own = Math.max(.12, 1 + shown * arm);
      const o = 4 * j;
      row[o] = Math.exp(1.3 * lop * m1) * own;
      row[o + 1] = Math.exp(lop * m1) * (1 + .6 * (own - 1));
      row[o + 2] = up * (gamerNoise(x, y, seed % 811 + .5) + .5 * gamerNoise(2 * x, 2 * y, seed % 811 + 1.5)) / (.2863 * Math.sqrt(1.25)) * smoothstep01(.5, 2, kpc);
      row[o + 3] = Math.exp(2 * lop * m1) * own ** 1.4;
      sums[0]! += row[o]!; sums[1]! += row[o + 1]!; sums[2]! += row[o + 3]!;
    }
    for (let j = 0; j < nF; j++) {
      const o = 4 * j, to = 4 * (i * nF + j);
      cells[to] = row[o]! * nF / sums[0]!; cells[to + 1] = row[o + 1]! * nF / sums[1]!;
      cells[to + 2] = row[o + 2]!; cells[to + 3] = row[o + 3]! * nF / sums[2]!;
    }
    const moved = off * smoothstep01(.6 * start, 2.2 * start + d1, r);
    shift[2 * i] = moved * Math.cos(offAt); shift[2 * i + 1] = moved * Math.sin(offAt);
  }
  return { cells, shift };
}

export function unevenAt(t: UnevenTable, x: number, y: number): { gas: number; stars: number; height: number; births: number; shift: [number, number] } {
  const u = Math.min(UNEVEN_R - 1.001, Math.max(0, Math.hypot(x, y) / UNEVEN_REACH * UNEVEN_R - .5)), v = (Math.atan2(y, x) / (2 * Math.PI) + 1) * UNEVEN_PHI - .5;
  const i = Math.floor(u), f = u - i, j = Math.floor(v), g = v - j, a = j % UNEVEN_PHI, b = (j + 1) % UNEVEN_PHI;
  const at = (c: number) => { const o = (q: number, w: number) => t.cells[4 * (q * UNEVEN_PHI + w) + c]!; return (1 - f) * ((1 - g) * o(i, a) + g * o(i, b)) + f * ((1 - g) * o(i + 1, a) + g * o(i + 1, b)); };
  const s = (c: number) => (1 - f) * t.shift[2 * i + c]! + f * t.shift[2 * i + 2 + c]!;
  return { gas: at(0), stars: at(1), height: at(2), births: at(3), shift: [s(0), s(1)] };
}
export function unevenBounds(t: UnevenTable, r0: number, r1: number): [number, number, number] {
  const row = (r: number) => Math.min(UNEVEN_R - 1, Math.max(0, Math.floor(r / UNEVEN_REACH * UNEVEN_R - .5)));
  let lo = 0, hi = 0, off = 0;
  for (let i = row(r0); i <= Math.min(UNEVEN_R - 1, row(r1) + 1); i++) {
    for (let j = 0; j < UNEVEN_PHI; j++) { const z = t.cells[4 * (i * UNEVEN_PHI + j) + 2]!; lo = Math.min(lo, z); hi = Math.max(hi, z); }
    off = Math.max(off, Math.hypot(t.shift[2 * i]!, t.shift[2 * i + 1]!));
  }
  return [lo, hi, off];
}
