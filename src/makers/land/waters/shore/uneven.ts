import { cos, sin } from '../../../../core/math/det';
import { toHalf } from '../../../../core/memory/f16';
import { shoreNoise } from './noise.twin';

// source: coast/breaking.rs surf, how raggedly a wave breaks and how unevenly it stands along its crest, in metres of the crest and in seconds or shares of its height;
// OURS, kept for thirty-two waves over 416 m of crest, and looked up as one: how early in long and in short patches, how much higher in long and in short ones, which part breaks now, how it swells, and how its thrown edge is torn
export const UNEVEN_M = 416, UNEVEN_KNOTS = 1280, UNEVEN_WAVES = 32;
export const UNEVEN = [
  [[13, 0.95]], [[3.7, 0.42], [1.3, 0.16]], [[6.5, 0.34]], [[1.9, 0.16]],
  [[7, 1.5], [2.3, 0.7]], [[2, 2.5]], [[1.7, 0.22]], [],
] as const satisfies readonly (readonly (readonly [lengthM: number, much: number])[])[];

// source: OURS, the old law's own noise, led over into its own beginning within the last two rounds, by weights that keep its spread
function knotAt(knot: number, wave: number, lengthM: number, seed: number) {
  const roundM = knot / UNEVEN_KNOTS * UNEVEN_M, at = (alongM: number) => shoreNoise([alongM / lengthM, wave * 1.37 + 0.2, 0.3], seed), over = (roundM - UNEVEN_M) / (2 * lengthM) + 1;
  return over > 0 ? cos(over * Math.PI / 2) * at(roundM) + sin(over * Math.PI / 2) * at(roundM - UNEVEN_M) : at(roundM);
}

// source: OURS, two rows of four half floats for each wave, as eight bits would step by a sixth of the largest difference between two knots, those of the second kind below all of the first
let kept: Uint16Array<ArrayBuffer> | undefined;
export function shoreUneven(): Uint16Array<ArrayBuffer> {
  if (kept) return kept;
  const tile = new Uint16Array(2 * 4 * UNEVEN_KNOTS * UNEVEN_WAVES);
  UNEVEN.forEach((parts, kind) => {
    for (let wave = 0; wave < UNEVEN_WAVES; wave++) for (let knot = 0; knot < UNEVEN_KNOTS; knot++) {
      let sum = 0;
      parts.forEach(([lengthM, much], part) => {
        sum += much * knotAt(knot, wave, lengthM, 32 + 10 * kind + part);
      });
      tile[4 * (((kind >> 2) * UNEVEN_WAVES + wave) * UNEVEN_KNOTS + knot) + (kind & 3)] = toHalf(sum);
    }
  });
  return kept = tile;
}
