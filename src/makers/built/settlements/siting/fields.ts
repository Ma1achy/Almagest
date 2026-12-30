import { draw } from '../../../../core/random/chain';
import type { CivilisationSnapshot, WorldPeopleRecord } from '../people';
import { LAND_USE_CODE, type RegionSettlements } from '../siting/sites';
import { gridCellOf, sampleGridField, type RegionGrid } from '../siting/terrain';
import {
  cutPolygon,
  interiorPointOf,
  orientedBoxFrame,
  pointInPolygon,
  polygonBounds,
} from '../town/geometry';
import {
  clampUnit,
  distance2M,
  polygonAreaM2,
  squareMetresToHectares,
  type Hectares,
  type LocalPoint2,
  type Metres,
} from '../units';

export type FieldCoverKind =
  | 'corn'
  | 'spring'
  | 'fallow'
  | 'grass'
  | 'meadow'
  | 'pasture'
  | 'wood'
  | 'moor'
  | 'orchard'
  | 'garden'
  | 'root'
  | 'desert'
  | 'built';

export interface RegionFieldPiece {
  readonly id: number;
  readonly ring: readonly LocalPoint2[];
  readonly centre: LocalPoint2;
  readonly areaHa: Hectares;
  readonly cover: FieldCoverKind;
  readonly ploughDirRad: number;
  readonly hedged: boolean;
  readonly slope: number;
  readonly parishIndex: number;
  readonly strips: readonly (readonly LocalPoint2[])[];
}

// source: cloud/settlements d2f53bc62 settlements/fields.ts sway(t)
export function ploughSway(fraction: number): number {
  return Math.sin(2 * Math.PI * (fraction - 0.5)) * 0.035;
}

// source: cloud/settlements d2f53bc62 settlements/fields.ts strips(p)
export function openFieldStrips(
  ring: readonly LocalPoint2[],
  centre: LocalPoint2,
  ploughDirRad: number,
  seed: number,
  pieceId: number,
): readonly (readonly LocalPoint2[])[] {
  const cosD = Math.cos(ploughDirRad);
  const sinD = Math.sin(ploughDirRad);
  const nx = -sinD;
  const ny = cosD;
  const stripWidthM = 7.5 + 3.5 * draw(seed, 'field.strip.width', pieceId);
  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  for (const point of ring) {
    const dx = point[0] - centre[0];
    const dy = point[1] - centre[1];
    const u = dx * cosD + dy * sinD;
    const v = dx * nx + dy * ny;
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  const spanU = maxU - minU;
  if (spanU < 12 || maxV - minV < stripWidthM * 1.5) return [];
  const out: LocalPoint2[][] = [];
  for (let v = minV + stripWidthM; v < maxV; v += stripWidthM) {
    let run: LocalPoint2[] = [];
    for (let k = 0; k <= 20; k++) {
      const fraction = k / 20;
      const u = minU + spanU * fraction;
      const shiftedV = v + ploughSway(fraction) * spanU;
      const point: LocalPoint2 = [centre[0] + cosD * u + nx * shiftedV, centre[1] + sinD * u + ny * shiftedV];
      if (pointInPolygon(ring, point[0], point[1])) {
        run.push(point);
      } else {
        if (run.length > 1) out.push(run);
        run = [];
      }
    }
    if (run.length > 1) out.push(run);
  }
  return out;
}

function splitFieldPiece(
  ring: readonly LocalPoint2[],
  grid: RegionGrid,
  seed: number,
  pieceId: number,
  slope: number,
  curl: number,
  ruler: boolean,
): readonly [readonly LocalPoint2[], readonly LocalPoint2[]] | null {
  const frame = orientedBoxFrame(ring);
  const gx = sampleGridField(grid, grid.gradEast, frame.centre[0], frame.centre[1]);
  const gy = sampleGridField(grid, grid.gradNorth, frame.centre[0], frame.centre[1]);
  const gradAngle = Math.atan2(gy, gx);
  let cutAngle = Math.atan2(frame.longAxis[1], frame.longAxis[0]) + Math.PI * 0.5;
  const slopeWeight = clampUnit((slope - 0.05) / 0.12);
  let bestDelta = Infinity;
  for (const candidate of [gradAngle, gradAngle + Math.PI * 0.5]) {
    let delta = (candidate - cutAngle) % Math.PI;
    if (delta > Math.PI * 0.5) delta -= Math.PI;
    if (delta < -Math.PI * 0.5) delta += Math.PI;
    if (Math.abs(delta) < Math.abs(bestDelta)) bestDelta = delta;
  }
  const initJitter = pieceId <= 8 ? 0.52 * (draw(seed, 'field.init.ang', pieceId) - 0.5) * 2 : 0;
  cutAngle += bestDelta * slopeWeight * 0.8 + initJitter + (ruler ? 0.04 : 0.20) * (draw(seed, 'field.cut.ang', pieceId) - 0.5) * 2;
  const offsetM = (draw(seed, 'field.cut.off', pieceId) - 0.5) * 0.5 * frame.halfLongM;
  const origin: LocalPoint2 = [
    frame.centre[0] + frame.longAxis[0] * offsetM,
    frame.centre[1] + frame.longAxis[1] * offsetM,
  ];
  const sign = draw(seed, 'field.cut.sign', pieceId) < 0.5 ? -1 : 1;
  const phase = draw(seed, 'field.cut.phase', pieceId) * Math.PI * 2;
  const cut = cutPolygon(
    ring,
    origin,
    [Math.cos(cutAngle), Math.sin(cutAngle)],
    ruler
      ? undefined
      : (fraction, lengthM) =>
          Math.sin(Math.PI * fraction) * Math.min(14, lengthM * 0.045) * Math.sin(fraction * Math.PI * 3 + phase) +
          sign * curl * 0.035 * lengthM * Math.sin(2 * Math.PI * fraction),
  );
  return cut ? [cut.left, cut.right] : null;
}

// source: cloud/settlements d2f53bc62 settlements/fields.ts Fields.share and Fields.cover
export function buildLocalFieldPatchwork(
  centre: LocalPoint2,
  halfSpanM: Metres,
  grid: RegionGrid,
  settlements: RegionSettlements,
  peopleRecord: WorldPeopleRecord,
  snapshot: CivilisationSnapshot,
  includeStrips = true,
): readonly RegionFieldPiece[] {
  const seed = settlements.regionSeed;
  const dry = grid.meanRainMYr < 0.4;
  const enclosedShare = peopleRecord.baseRecord.society.enclosed;
  const curl = peopleRecord.baseRecord.habits.curl;
  const industrial = snapshot.development.active.has('steam') || snapshot.development.active.has('electric');
  const farmingYear = peopleRecord.plan.steps.farming.firstReachedYears ?? 0;
  const farmingAgeYears = Math.max(0, snapshot.elapsedYears - farmingYear);
  const hedgedByAge = enclosedShare > 0.45 || industrial || (snapshot.development.active.has('metal') && farmingAgeYears > 1800);
  const ruler = peopleRecord.baseRecord.society.planningOrder > 0.72;
  const bounds: readonly LocalPoint2[] = [
    [centre[0] - halfSpanM, centre[1] - halfSpanM],
    [centre[0] + halfSpanM, centre[1] - halfSpanM],
    [centre[0] + halfSpanM, centre[1] + halfSpanM],
    [centre[0] - halfSpanM, centre[1] + halfSpanM],
  ];

  const queue: { readonly ring: readonly LocalPoint2[]; readonly group: number }[] = [{ ring: bounds, group: 1 }];
  const pieces: RegionFieldPiece[] = [];
  let seq = 0;

  while (queue.length > 0 && pieces.length < 480) {
    const item = queue.pop()!;
    const areaHa = squareMetresToHectares(polygonAreaM2(item.ring));
    const mid = interiorPointOf(item.ring, seed + seq);
    const cell = gridCellOf(grid, mid[0], mid[1]);
    if (grid.isSea[cell]) continue;
    const slope = sampleGridField(grid, grid.slopeRatio, mid[0], mid[1]);
    const soil = sampleGridField(grid, grid.soilWorth, mid[0], mid[1]);
    const wood = sampleGridField(grid, grid.woodWorth, mid[0], mid[1]);
    const elev = sampleGridField(grid, grid.elevationM, mid[0], mid[1]);
    const overWater = sampleGridField(grid, grid.heightOverWaterM, mid[0], mid[1]);
    const distFromCentreM = distance2M(mid, centre);
    const landCode = settlements.landUseByCell[cell]!;
    const isHill = elev > 420 || soil < 0.08 || slope > 0.42;
    const woodRoll = draw(seed, 'field.wood', seq);
    // source: cloud/settlements d2f53bc62 settlements/fields.ts share() woodland clearance law
    const groveWave = Math.sin(mid[0] / 430 + seed * 0.13) * Math.cos(mid[1] / 410 - seed * 0.09) * 0.45 + (woodRoll - 0.5) * 0.7;
    const farWoodBias = clampUnit((distFromCentreM - 650) / 1700) * 1.1;
    const isWood = !isHill && (
      landCode === LAND_USE_CODE.wood ||
      slope > 0.24 ||
      (wood > 0.2 && groveWave + farWoodBias - soil * 0.75 > 0.52)
    );
    const isMeadow = !isHill && !isWood && overWater < 2.2 && slope < 0.06;
    const targetHa = isHill
      ? 24
      : isWood
        ? 10
        : isMeadow
          ? 3.8
          : (hedgedByAge ? 3.2 : 5.8) * (0.6 + 0.8 * draw(seed, 'field.want', seq)) * (distFromCentreM < 380 ? 0.45 : 1);

    if (areaHa > targetHa * 1.45 && areaHa > 0.45) {
      const split = splitFieldPiece(item.ring, grid, seed, ++seq, slope, curl, ruler);
      if (split) {
        queue.push({ ring: split[0], group: item.group }, { ring: split[1], group: item.group + 1 });
        continue;
      }
    }

    const id = ++seq;
    const frame = orientedBoxFrame(item.ring);
    const gx = sampleGridField(grid, grid.gradEast, mid[0], mid[1]);
    const gy = sampleGridField(grid, grid.gradNorth, mid[0], mid[1]);
    const ploughDirRad = slope > 0.12 ? Math.atan2(gx, -gy) : Math.atan2(frame.longAxis[1], frame.longAxis[0]);
    const hedged = !isHill && !isWood && (hedgedByAge || distFromCentreM < 360);
    const roll = draw(seed, 'field.cover', id);
    let cover: FieldCoverKind;
    if (!snapshot.alive) {
      cover = isHill ? (dry ? 'desert' : 'moor') : isWood || roll < 0.45 ? 'wood' : 'pasture';
    } else if (isHill) {
      cover = dry ? 'desert' : 'moor';
    } else if (isWood) {
      cover = 'wood';
    } else if (isMeadow) {
      cover = industrial && roll < 0.35 ? 'pasture' : 'meadow';
    } else if (dry) {
      cover = roll < 0.3 ? 'orchard' : roll < 0.5 ? 'garden' : roll < 0.72 ? 'corn' : roll < 0.86 ? 'grass' : 'fallow';
    } else if (distFromCentreM < 420 && areaHa < 1.8 && roll < 0.38) {
      cover = roll < 0.2 ? 'orchard' : 'garden';
    } else if (!hedged) {
      const phase = item.group % 3;
      cover = phase === 0 ? 'corn' : phase === 1 ? 'spring' : 'fallow';
    } else {
      const ploughShare = clampUnit((0.38 + 0.58 * soil - 1.5 * slope) * (industrial ? 0.82 : 1));
      cover = roll < ploughShare * 0.45
        ? 'corn'
        : roll < ploughShare * 0.64
          ? 'spring'
          : roll < ploughShare * 0.82
            ? 'root'
            : roll < ploughShare
              ? 'grass'
              : 'pasture';
    }

    const [minE, minN, maxE, maxN] = polygonBounds(item.ring);
    if (maxE - minE < 8 || maxN - minN < 8) continue;
    const wantStrips = includeStrips && !hedged && (cover === 'corn' || cover === 'spring' || cover === 'fallow');
    const strips = wantStrips ? openFieldStrips(item.ring, mid, ploughDirRad, seed, id) : [];
    const parishIndex = settlements.ownerByCell[cell] ?? -1;

    pieces.push({
      id,
      ring: item.ring,
      centre: mid,
      areaHa,
      cover,
      ploughDirRad,
      hedged,
      slope,
      parishIndex,
      strips,
    });
  }

  return pieces;
}
