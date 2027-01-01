import { atan2, hypot } from '../../../../core/math/det';
import { succeeded } from '../../../../core/result';
import type { Answer } from '../../../../universe/address/faces';
import type { MoverKey } from '../records';
import { findNearestSeaCell } from '../routes';
import type { SettlementSite } from '../siting/sites';
import { gridCellOf, type RegionGrid } from '../siting/terrain';
import { distance2M, type LocalPoint2, type Metres } from '../units';
import { arm, exposure } from './exposure';
import { ensureCounterClockwise } from './geometry';

interface Sounding {
  readonly sea: boolean;
  readonly depthM: Metres;
  readonly suitable: boolean;
  readonly highWaterM: Metres;
  readonly bedHeightM: Metres;
  readonly tidalRangeM: Metres;
}

export interface Quay {
  readonly kind: 'quay';
  readonly at: LocalPoint2;
  readonly elevationM: Metres;
  readonly lowWaterM: Metres;
  readonly bedM: Metres;
  readonly lengthM: Metres;
  readonly frontM: readonly [LocalPoint2, LocalPoint2];
  readonly breakwater?: readonly { pointM: LocalPoint2; bedM: Metres; crestM: Metres }[];
  readonly yardM: readonly LocalPoint2[];
  readonly berths: readonly { design: string; atM: LocalPoint2; turnRad: number; maxHullM: Metres; depthM: Metres }[];
}

// source: cloud/settlements d2f53bc62 coast.ts Coast.to, dimensions in metres
const fishing = { design: 'rowing', lengthM: 46, depthM: 1.6, reachM: 26, backM: 14, hullM: 9, gapM: 5, shiftM: 0 };
const trade = [
  { mover: 'ship', design: 'fishing', lengthM: 1050, depthM: 5, reachM: 190, backM: 40, hullM: 75, gapM: 14, shiftM: 120 },
  { mover: 'sail', design: 'sailing', lengthM: 420, depthM: 3, reachM: 60, backM: 25, hullM: 32, gapM: 10, shiftM: 0 },
  { mover: 'boat', design: 'rowing', lengthM: 150, depthM: 2, reachM: 30, backM: 25, hullM: 18, gapM: 8, shiftM: 0 },
] as const;

// source: cloud/settlements d2f53bc62 coast.ts Coast.edge, win, quay and stage.ts port
export function* surveyQuay(
  grid: RegionGrid,
  site: Pick<SettlementSite, 'cellIndex' | 'centre' | 'rank'>,
  movers: readonly MoverKey[],
  sound: (atM: LocalPoint2, cellM: Metres) => Answer<Sounding>,
): Generator<void, Answer<Quay | undefined>> {
  const chief = site.rank === 1;
  const design = chief ? trade.find(entry => movers.includes(entry.mover)) : movers.includes('boat') ? fishing : undefined;
  const seaCell = findNearestSeaCell(grid, site.cellIndex);
  if (!design || seaCell < 0) return succeeded(undefined);
  const { lengthM, reachM, backM, hullM, gapM, shiftM, depthM } = design;
  const sea = grid.pointM(seaCell);
  const first = sound(site.centre, hullM);
  if (!first.ok) return first;
  const last = sound(sea, hullM);
  if (!last.ok) return last;
  if (first.value.sea || !last.value.sea) return succeeded(undefined);
  const coast = function* (seaM: LocalPoint2): Generator<void, Answer<LocalPoint2>> {
    let landM = site.centre;
    // source: resolve the shore to a centimetre in the local metre frame
    while (distance2M(landM, seaM) > 0.01) {
      yield;
      const mid: LocalPoint2 = [(landM[0] + seaM[0]) / 2, (landM[1] + seaM[1]) / 2];
      const reading = sound(mid, hullM);
      if (!reading.ok) return reading;
      if (reading.value.sea) seaM = mid;
      else landM = mid;
    }
    return succeeded(landM);
  };
  const crossing = yield* coast(sea);
  if (!crossing.ok) return crossing;
  let land = crossing.value;
  const slopeE = grid.elevationAtM(land[0] - lengthM / 2, land[1]) - grid.elevationAtM(land[0] + lengthM / 2, land[1]);
  const slopeN = grid.elevationAtM(land[0], land[1] - lengthM / 2) - grid.elevationAtM(land[0], land[1] + lengthM / 2);
  const fall = hypot(slopeE, slopeN);
  if (fall === 0) return succeeded(undefined);
  const outE = slopeE / fall, outN = slopeN / fall;
  const [eastM, northM] = site.centre;
  const normalM = (sea[0] - eastM) * outE + (sea[1] - northM) * outN;
  const projected: LocalPoint2 = [eastM + normalM * outE, northM + normalM * outN];
  if (normalM > 0 && distance2M(projected, sea) > 0) {
    const wet = sound(projected, hullM);
    if (!wet.ok) return wet;
    if (wet.value.sea) {
      const nearest = yield* coast(projected);
      if (!nearest.ok) return nearest;
      if (distance2M(nearest.value, site.centre) < distance2M(land, site.centre)) land = nearest.value;
    }
  }
  if (!chief && distance2M(land, site.centre) > 500) return succeeded(undefined);
  const at = (alongM: Metres, outM: Metres): LocalPoint2 => [
    land[0] + outN * (alongM + shiftM) + outE * outM,
    land[1] - outE * (alongM + shiftM) + outN * outM,
  ];
  let advanceM = 20;
  for (; advanceM < reachM; advanceM += 10) {
    yield;
    let meanDepthM = 0;
    for (let i = -3; i <= 3; i++) {
      const read = sound(at(i * lengthM / 7, advanceM), hullM);
      if (!read.ok) return read;
      meanDepthM += (read.value.sea ? read.value.depthM : -1) / 7;
    }
    if (meanDepthM > depthM) break;
  }
  const halfM = lengthM / 2;
  const frontM = [at(-halfM, advanceM), at(halfM, advanceM)] as const;
  const yardM = ensureCounterClockwise([at(-halfM, -backM), at(halfM, -backM), frontM[1], frontM[0]]);
  const turnRad = atan2(-outE, outN);
  const berths = [];
  let highWaterM = -Infinity, lowWaterM = Infinity, bedM = Infinity;
  for (let offsetM = hullM * 0.7; offsetM < lengthM - hullM * 0.5; offsetM += hullM + gapM) {
    yield;
    const atM = at(offsetM - halfM, advanceM + hullM * 0.09);
    const reading = sound(atM, hullM);
    if (!reading.ok) return reading;
    const water = reading.value;
    if (!water.sea || !water.suitable || water.depthM < depthM) continue;
    highWaterM = Math.max(highWaterM, water.highWaterM);
    lowWaterM = Math.min(lowWaterM, water.highWaterM - water.tidalRangeM);
    bedM = Math.min(bedM, water.bedHeightM);
    berths.push({ design: design.design, atM, turnRad, maxHullM: hullM, depthM: water.depthM });
  }
  if (!berths.length) return succeeded(undefined);
  const open = (eastM: number, northM: number) => exposure(eastM, northM, grid.halfExtentM,
    (x, y) => !!grid.isSea[gridCellOf(grid, x, y)]);
  const breakwater = [];
  // source: cloud/settlements coast.ts Coast.to and Coast.arm, open sea at 200 m and crest above high water.
  if (!chief && open(...at(0, 200)) > 0.9) {
    for (const pointM of arm(at, open)) {
      yield;
      const base = sound(pointM, 5);
      if (!base.ok) return base;
      breakwater.push({ pointM, bedM: base.value.bedHeightM, crestM: highWaterM + 2.4 });
    }
  }
  return succeeded({ kind: 'quay', lengthM: distance2M(...frontM), lowWaterM, bedM, breakwater: breakwater.length ? breakwater : undefined, frontM, yardM, berths, at: at(0, advanceM), elevationM: highWaterM + 2.1 });
}
