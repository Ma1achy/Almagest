import { crowded_row } from '../../../../core/math/geometry/crowded.twin';
import { atan2, cos, exp, hypot, log, sin, whole } from '../../../../core/math/det';
import { len, PI, sub, TAU } from '../../../../core/math/vec';
import { gravityM3KgS2 } from '../../../../core/physics/constants';
import { atTime, axes, through } from '../../../../core/physics/orbits/conic';
import { pushed } from '../../../../core/physics/orbits/pushed';
import { AU } from '../../../../universe/systems/record';
import { comesOff, dustBeta, dustSpeedMs } from '../comet';
import { COARSEST_M, FINEST_M, grainKgM3, grainSteps, sizesBetween, type Grain } from './grains';
import { inTailAxes, tailAxes, type TailAsk } from './axes';

export interface DustTail { readonly radii: number; readonly turns: number; readonly leastM: number; readonly mostM: number; readonly cells: Float32Array<ArrayBuffer> }

export const RADII = 160, TURNS = 256;
const LEAST_M = 1e6, MOST_M = 4e11;
// source: OURS, a grain of a day is the youngest that stands outside the head of a comet, and those of some five years are so few and so far spread that no edge is seen where they end
const SIZES = 64, AGES = 96, YOUNGEST_S = 1500, OLDEST_S = 1.5e8;
// source: OURS, the parts that a mesh of sizes and ages is split into where it is laid on the cells
const SPLIT = 8;
// source: OURS, the spread of the logarithm of a shell's radius, so that shells of neighbouring ages join
const SHELL = .5 * log(OLDEST_S / YOUNGEST_S) / (AGES - 1);
const NONE = -200;

// source: planet-discs-2/volume.py, rows crowd about the middle: turn = pi (.42 u + .58 u^3); core/math/geometry/crowded.wgsl is the way back
export const turnAt = (u: number) => PI * u * (.42 + .58 * u * u);
// source: Harker et al. 2002 as in arXiv:1703.00928, the numbers of Hale-Bopp's grains fell with the 3.4th power of their size near 3 au and with the 3.7th within three months of its perihelion, some 1.5 au
const FALLS = { far: 3.4, near: 3.7, farM: 3 * AU, nearM: 1.5 * AU } as const;
export const sizeIndex = (distanceM: number) => FALLS.near + (FALLS.far - FALLS.near) * Math.min(1, Math.max(0, log(distanceM / FALLS.nearM) / log(FALLS.farM / FALLS.nearM)));
// source: Hanner 1983 as in arXiv:astro-ph/0607416, none below .1 um and most at the peak; Harker, AAS 195 (2000) 58.03, in Hale-Bopp it stood at .2 um
const PEAK_M = 2e-7;
export const grainNumber = (grainM: number, falls: number) => grainM > FINEST_M ? exp(falls * (PEAK_M / FINEST_M - 1) * log(1 - FINEST_M / grainM) + falls * log(FINEST_M / grainM)) : 0;

// source: OURS, the same grains leave every comet
let known: readonly Grain[] | undefined;

interface Shell { readonly x: number; readonly y: number; readonly wideM: number; readonly areaM2S: number; readonly ageS: number }

export function* dustSteps(ask: TailAsk): Generator<void, DustTail> {
  const mu = gravityM3KgS2 * ask.starKg, frame = tailAxes(ask), path = through(mu, { r: ask.fromStarM, v: ask.velocityMs }, 0), basis = axes(path);
  const most = COARSEST_M, least = FINEST_M, perAge = log(OLDEST_S / YOUNGEST_S) / (AGES - 1);
  const sizes = sizesBetween(least, most, SIZES), heavy = sizes.map(grainKgM3), grains: Grain[] = [...known ?? []];
  if (!known) for (const grainM of sizes) { yield; grains.push(yield* grainSteps(grainM)); }
  known = grains;
  const pushes = sizes.map((grainM, j) => grains[j]!.pushed * dustBeta(ask.starWatts, ask.starKg, grainM, heavy[j]!));
  const shells: Shell[][] = [];
  for (let i = 0; i < AGES; i++, yield) {
    const ageS = YOUNGEST_S * exp(i * perAge), left = atTime(path, -ageS, basis), distanceM = len(left.r), gives = comesOff(ask, distanceM);
    const weight = sizes.map((grainM, j) => heavy[j]! * whole(grainM, 4) * grainNumber(grainM, sizeIndex(distanceM))), all = weight.reduce((sum, w) => sum + w, 0);
    shells.push(sizes.map((grainM, j) => {
      const [x, y] = inTailAxes(frame, sub(pushed(mu, pushes[j]!, left, ageS).r, ask.fromStarM));
      // source: arXiv:2503.05291 eqs. 6 to 8, so much dust of a size has pi a^2 / (4/3 pi a^3 rho) of cross-section a kilogram
      return { x, y, wideM: dustSpeedMs(gives, ask.radiusM, grainM, heavy[j]!) * ageS, areaM2S: gives.dustKgS * weight[j]! / all * 3 / (4 * heavy[j]! * grainM) * grains[j]!.sends, ageS };
    }));
  }
  const perRadius = log(MOST_M / LEAST_M) / RADII, radii = Float64Array.from({ length: RADII }, (_, a) => LEAST_M * exp((a + .5) * perRadius));
  const turns = Float64Array.from({ length: TURNS }, (_, b) => turnAt((b + .5) / TURNS * 2 - 1));
  const ways = Array.from(turns, turn => [cos(turn), sin(turn)] as const);
  const dense = new Float64Array(RADII * TURNS), falls = new Float64Array(RADII * TURNS), laid = new Float64Array(3 * RADII * TURNS);

  // source: OURS, a shell about a place nearer than its own radius is laid as a shell, which gives a coma its 1/r^2; one that has gone farther as the normal spread of the same size
  for (let i = 0; i < AGES; i++) for (let j = 0; j < SIZES; j++) {
    const { x, y, wideM, areaM2S, ageS } = shells[i]![j]!, farM = hypot(x, y);
    if (!(areaM2S > 0) || farM >= wideM) continue;
    yield;
    const areaM2 = areaM2S * ageS * perAge, at = areaM2 / (4 * PI * whole(wideM, 3) * SHELL * Math.sqrt(TAU)) * exp(-4.5 * SHELL * SHELL);
    for (let a = 0; a < RADII; a++) {
      const r = radii[a]!;
      if (a % 32 === 31) yield;
      if (r < .3 * wideM - farM || r > 3 * wideM + farM) continue;
      for (let b = 0; b < TURNS; b++) {
        const d = Math.sqrt(Math.max(r * r + farM * farM - 2 * r * (x * ways[b]![0] + y * ways[b]![1]), 1)), u = log(d / wideM) / SHELL;
        if (Math.abs(u) > 4) continue;
        const n = at * exp(-.5 * u * u);
        dense[a * TURNS + b]! += n;
        falls[a * TURNS + b]! += n * 3 * r * farM / (wideM * wideM);
      }
    }
  }
  for (let i = 0; i + 1 < AGES; i++) for (let j = 0; j + 1 < SIZES; j++) {
    const corners = [shells[i]![j]!, shells[i]![j + 1]!, shells[i + 1]![j]!, shells[i + 1]![j + 1]!] as const;
    if (j % 2 === 0) yield;
    for (let p = 0; p < SPLIT; p++) for (let q = 0; q < SPLIT; q++) {
      const s = (p + .5) / SPLIT, t = (q + .5) / SPLIT, w = [(1 - s) * (1 - t), (1 - s) * t, s * (1 - t), s * t] as const;
      const of = (each: (shell: Shell) => number) => w.reduce<number>((sum, k, n) => sum + k * each(corners[n]!), 0);
      const x = of(shell => shell.x), y = of(shell => shell.y), wideM = of(shell => shell.wideM), farM = hypot(x, y);
      if (farM < wideM || farM < LEAST_M || farM >= MOST_M) continue;
      const a = Math.min(RADII - 1, Math.floor(log(farM / LEAST_M) / perRadius)), b = Math.min(TURNS - 1, Math.floor((crowded_row(atan2(y, x) / PI) + 1) / 2 * TURNS)), k = 3 * (a * TURNS + b);
      const areaM2 = of(shell => shell.areaM2S * shell.ageS) * perAge / (SPLIT * SPLIT);
      laid[k]! += areaM2;
      laid[k + 1]! += areaM2 * wideM * wideM / 3;
      laid[k + 2]! += areaM2 * farM;
    }
  }
  for (let a = 0; a < RADII; a++) for (let b = 0; b < TURNS; b++) {
    if (b % 4 === 0) yield;
    const k = 3 * (a * TURNS + b), areaM2 = laid[k]!;
    if (!(areaM2 > 0)) continue;
    const farM = laid[k + 2]! / areaM2, way = ways[b]!, up2 = laid[k + 1]! / areaM2, cellM = .5 * farM * Math.max(perRadius, turnAt((b + 1) / TURNS * 2 - 1) - turnAt(b / TURNS * 2 - 1));
    const wide2 = up2 + cellM * cellM, reachM = 4 * Math.sqrt(wide2), at = areaM2 / (wide2 * Math.sqrt(up2) * TAU * Math.sqrt(TAU));
    const from = Math.max(0, Math.floor(log(Math.max(farM - reachM, LEAST_M) / LEAST_M) / perRadius)), to = Math.min(RADII - 1, Math.ceil(log((farM + reachM) / LEAST_M) / perRadius));
    for (let c = from; c <= to; c++) {
      if (c % 32 === 31) yield;
      const r = radii[c]!;
      for (let d = 0; d < TURNS; d++) {
        const off2 = (r - farM) * (r - farM) + 2 * r * farM * (1 - way[0] * ways[d]![0] - way[1] * ways[d]![1]);
        if (off2 > 16 * wide2) continue;
        const n = at * exp(-.5 * off2 / wide2);
        dense[c * TURNS + d]! += n;
        falls[c * TURNS + d]! += n * r * farM / up2;
      }
    }
  }
  const cells = new Float32Array(4 * Math.ceil(RADII * TURNS / 2));
  for (let k = 0; k < RADII * TURNS; k++) {
    cells[2 * k] = dense[k]! > 0 ? Math.max(NONE, log(dense[k]!)) : NONE;
    cells[2 * k + 1] = dense[k]! > 0 ? log(1 + falls[k]! / dense[k]!) : 0;
  }
  return { radii: RADII, turns: TURNS, leastM: LEAST_M, mostM: MOST_M, cells };
}
