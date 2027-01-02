import { keeps } from '../medium';
import type { Ears, Source, Tail } from './faces';
import { traceBouncePaths, type BounceOptions } from './paths/bounces';
import { TailCells, type CellsHeard } from './cells';
import { metresIn, METRES_PER_PC, traceStraightPaths, type TracedPath } from './paths/straight';
import type { TailOptions } from '../mix/tail';
import { positionAt } from '../../../core/physics/frames/coordinates';
import { add as along, dot, len, sub, type Vector3 } from '../../../core/math/vec';
import type { SoundWorld } from '../world';

export interface SolveOptions { readonly cells: TailCells; readonly voices?: number; readonly bounces?: Omit<BounceOptions, 'seed' | 'cellM'>; readonly tail?: TailOptions }
export interface Solved { readonly paths: readonly TracedPath[]; readonly tail: Tail; readonly cells: CellsHeard['cells']; readonly hitsByStuff: CellsHeard['hitsByStuff']; readonly heard: readonly Source[]; readonly untold: readonly string[] }

const VOICES = 24;
// source: weight of each band as the ear hears it, IEC 61672 curve A as power.
const EAR_WEIGHS = [-26.2, -16.1, -8.6, -3.2, 0, 1.2, 1, -1.1].map(db => 10 ** (db / 10));
const byAddress = (a: string, b: string) => a < b ? -1 : Number(a > b);

export function loudest(world: SoundWorld, sources: readonly Source[], ears: Ears, voices: number): Source[] {
  const ear = metresIn(world, ears.place), medium = world.medium(ear);
  if (!medium) return [];
  const candidates = sources.flatMap(source => {
    const farM = Math.max(1, len(sub(metresIn(world, source.place), ear)));
    if (farM > source.reach) return [];
    const bands = source.power.map((p, b) => p * EAR_WEIGHS[b]! * keeps(medium, b, farM) / farM ** 2);
    return [{ source, bands, loud: bands.reduce((sum, x) => sum + x, 0) }];
  }).sort((a, b) => b.loud - a.loud || byAddress(a.source.address, b.source.address));
  if (candidates.length <= voices) return candidates.map(x => x.source);
  // source: Moore, An Introduction to the Psychology of Hearing, simultaneous masking. Octave signal-to-masker ratios for voice allocation only.
  const selected: Source[] = [], mask = new Float64Array(EAR_WEIGHS.length);
  for (let i = 0; i < voices; i++) {
    let best = 0, score = -Infinity;
    for (const [index, candidate] of candidates.entries()) {
      const contrast = candidate.bands.reduce((sum, p, b) => sum + p / (p + mask[b]! || 1), 0);
      const value = i ? contrast : candidate.loud;
      if (value > score) { best = index; score = value; }
    }
    const picked = candidates.splice(best, 1)[0]!;
    selected.push(picked.source);
    picked.bands.forEach((power, b) => { mask[b]! += power; });
  }
  return selected;
}

const MOST_MACH = 0.9;
// source: retarded time of a source in even motion, Pierce 1981 Acoustics 9-1: |r - v tau| = c tau, all speeds against the medium.
export function whereItSounded(world: SoundWorld, source: Source, ears: Ears): Source {
  const ear = metresIn(world, ears.place), from = metresIn(world, source.place), medium = world.medium(ear);
  if (!medium) return source;
  const wind = medium.windMps, v: Vector3 = [source.velocity[0] - wind[0], source.velocity[1] - wind[1], source.velocity[2] - wind[2]], speed = len(v);
  if (speed === 0) return source;
  const c = medium.soundMps, slow = Math.min(1, MOST_MACH * c / speed), r = sub(from, ear), rv = slow * dot(r, v), left = c * c - (slow * speed) ** 2;
  const tau = (Math.sqrt(rv * rv + left * dot(r, r)) - rv) / left, unitM = world.frame.unitPc * METRES_PER_PC, then = along(from, [source.velocity[0], source.velocity[1], source.velocity[2]], -slow * tau);
  return { ...source, place: positionAt(world.frame, [then[0] / unitM, then[1] / unitM, then[2] / unitM]) };
}

export function solveSound(world: SoundWorld, sources: readonly Source[], ears: Ears, { cells, voices = VOICES, bounces, tail }: SolveOptions): Solved {
  const heard = loudest(world, sources, ears, voices), paths = heard.flatMap(source => {
    const then = whereItSounded(world, source, ears), { direct, bounced } = traceBouncePaths(world, then, ears, traceStraightPaths(world, then, ears), { ...bounces, seed: cells.universeSeed, cellM: cells.wideM });
    return [...direct, ...bounced];
  }).sort((a, b) => byAddress(a.from, b.from) || a.order - b.order || a.delay - b.delay);
  const late = cells.at(world, metresIn(world, ears.place), tail);
  return { paths, tail: late.tail, cells: late.cells, hitsByStuff: late.hitsByStuff, heard, untold: [...world.untold].sort(byAddress) };
}
