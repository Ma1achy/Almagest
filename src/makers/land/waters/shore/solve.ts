import { madeRecord } from '../../../../core/loading/maker-request';
import { add, dot, scale, unit, type Vector3 } from '../../../../core/math/vec';
import { answer, seaCore } from '../../sea/core';
import { clamp } from '../../terrain/noise';
import { eastNorthAt } from '../compass';
import { SHORE_HALF_M, SHORE_NODES, type ShoreFrame, type ShoreLine } from './frame';
import type { ShoreSea } from './sea';

const GIVEN = 29;
// source: coast/map.rs at, A, RC and RS
const SHARES = [1, 4, 5];
export const SHORE_ROWS = 8;

export interface ShoreMap {
  readonly frame: ShoreFrame;
  readonly radiusM: number;
  readonly rows: Float32Array<ArrayBuffer>;
  readonly heightM: number;
  readonly periodS: number;
  readonly way: readonly [number, number];
  readonly levelM: number;
  readonly figureRiseM?: number;
  readonly lateS: number;
  readonly windOutMS: number;
  readonly seaward: Vector3;
}

// source: OURS, the solver of the coast lets waves in from the sea side alone; those that run along a shore or off the land come round to it lower
const MOST_ASLANT_RAD = 0.7, LEAST_SHARE = 0.15;

export function solveShore(frame: ShoreFrame, radiusM: number, { heightM, periodS, directionRad, windMS, windRad }: ShoreSea, bedM: Float32Array, hard: Float32Array, line: ShoreLine, lineM: Float32Array, levelM: number, gravityMS2: number): ShoreMap {
  const [east, north] = eastNorthAt(frame.middle), runs: Vector3 = add(scale(east, Math.cos(directionRad)), scale(north, Math.sin(directionRad)));
  const aslant = Math.atan2(-dot(runs, frame.along), -dot(runs, frame.out)), turned = clamp(aslant, -MOST_ASLANT_RAD, MOST_ASLANT_RAD);
  const share = Math.sqrt(Math.max(LEAST_SHARE ** 2, Math.cos(Math.max(0, Math.abs(aslant) - MOST_ASLANT_RAD)))), angle = Math.PI + turned;
  const high = heightM * share, count = SHORE_NODES * SHORE_NODES;
  const solved = seaCore.ask(core => {
    const floats = 2 * count + lineM.length, at = core.room(floats), given = new Float32Array(core.memory.buffer, at, floats);
    given.set(bedM);
    given.set(hard, count);
    given.set(lineM, 2 * count);
    madeRecord(core.shore(SHORE_NODES, SHORE_HALF_M, high, periodS, angle, gravityMS2, line.stepM, line.lastM), 'shore');
    return answer(core);
  });
  const [edgeHighM, cameS] = solved.subarray(GIVEN * count) as unknown as [number, number], rows = new Float32Array(4 * SHORE_ROWS * count);
  for (let i = 0; i < count; i++) {
    rows.set(solved.subarray(GIVEN * i, GIVEN * (i + 1)), 4 * SHORE_ROWS * i);
    // source: OURS, the maker counts heights in those of the sea at the edge of its square, which another square does not share, and the map in those of the deep sea
    for (const share of SHARES) rows[4 * SHORE_ROWS * i + share]! *= edgeHighM / high;
    rows[4 * SHORE_ROWS * i + GIVEN] = bedM[i]!;
    rows[4 * SHORE_ROWS * i + GIVEN + 1] = hard[i]!;
  }
  // source: OURS, places along a crest are counted across the way of the deep sea, which all squares share
  const way = [Math.cos(angle), Math.sin(angle)] as const;
  // source: OURS, far out the sea runs as over deep water, and from there its crests are followed over the bed to the middle of the side that looks out, where coast/map.rs begins its times
  const deepPerM = (2 * Math.PI / periodS) ** 2 / gravityMS2, setOff = [line.fromM, frame.atM[1] + SHORE_HALF_M / SHORE_NODES] as const;
  let sea = SHORE_NODES * (SHORE_NODES >> 1) + SHORE_NODES - 1;
  for (let i = 0; i < count; i++) if (bedM[i]! < Math.min(-0.8 * high, bedM[sea]!)) sea = i;
  const across = (n: number) => ((n + 0.5) / SHORE_NODES * 2 - 1) * SHORE_HALF_M / radiusM;
  const seaward = unit(add(frame.middle, add(scale(frame.out, across(sea % SHORE_NODES)), scale(frame.along, across(Math.floor(sea / SHORE_NODES))))));
  return { frame, seaward, radiusM, rows, heightM: high, periodS, way, levelM, lateS: deepPerM * (Math.cos(angle) * setOff[0] + Math.sin(angle) * setOff[1]) * periodS / (2 * Math.PI) + cameS,
    windOutMS: windMS * dot(add(scale(east, Math.cos(windRad)), scale(north, Math.sin(windRad))), frame.out) };
}
