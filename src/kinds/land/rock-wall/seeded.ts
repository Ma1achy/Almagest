import { packNormal } from '../../../core/math/geometry/normal';
import { add, across, clamp, cross, len, scale, unit } from '../../../core/math/vec';
import { placedOver, plumbUp } from '../../../makers/land/planet-sites/land/ground/datum';
import type { MaterialRow, Quat, Vector3 } from '../../../core/physics/matter/types';
import type { Metres } from '../../../core/units';
import { KINDS } from '../../../engine/simulate/matter/kinds';
import type { Cell, PlaceContext } from '../../../engine/run/things/kind';
import { cellMiddle, inCell } from '../../../engine/run/things/place';
import type { Made } from '../../../makers/shared/records/things';
import { bit, hash, sat } from '../../../makers/land/terrain/patterns/lib.ts';
import type { RockMaterialId } from '../../../makers/land/terrain/crags/rock-profiles';
import { rockFaceFromHistory, type RockFaceRecord, type WorldRockHistory } from '../../../makers/land/terrain/rock-look/records';
import { rockWallSurfaceSampleAt } from '../../../makers/land/terrain/rock-look/weathering';

export interface SeededWallTile {
  readonly kind: 'seeded';
  readonly record: RockFaceRecord;
  readonly wall: number;
  readonly s0: Metres;
  readonly z0: Metres;
  readonly sideM: Metres;
  readonly mid: Vector3;
  readonly reachM: Metres;
  readonly corners: readonly [Vector3, Vector3, Vector3, Vector3];
  readonly snow: number;
  readonly originM: Vector3;
  readonly tangent: Vector3;
  readonly outward: Vector3;
  readonly up: Vector3;
}

const IDENTITY_QUAT: Quat = [0, 0, 0, 1];
const WORDS = 5;
const GRID_STEPS = 5;

function toByte(value: number): number {
  return Math.round(255 * clamp(value, 0, 1));
}

function sheetPointBodyM(
  tile: Pick<SeededWallTile, 'originM' | 'tangent' | 'outward' | 'up'>,
  alongM: Metres,
  outM: Metres,
  heightM: Metres,
): Vector3 {
  return [
    tile.originM[0] + tile.tangent[0] * alongM + tile.outward[0] * outM + tile.up[0] * heightM,
    tile.originM[1] + tile.tangent[1] * alongM + tile.outward[1] * outM + tile.up[1] * heightM,
    tile.originM[2] + tile.tangent[2] * alongM + tile.outward[2] * outM + tile.up[2] * heightM,
  ];
}

const WALL_ROCK_BY_MATERIAL: Readonly<Record<RockMaterialId, (seed: number) => MaterialRow>> = {
  granite: seed => KINDS.granite(seed),
  sandstone: seed => KINDS.sandstone(seed),
  slate: seed => KINDS.slate(seed),
  basalt: seed => KINDS.basalt(seed),
  shale: seed => KINDS.shale(seed),
  ice: seed => KINDS.ice(seed),
  limestone: seed => KINDS.limestone(seed),
};

export function seededWallRock(record: RockFaceRecord): MaterialRow {
  return WALL_ROCK_BY_MATERIAL[record.materialId](record.seed);
}

export function seededWallTilesFromRecord(
  record: RockFaceRecord,
  wall: number,
  originM: Vector3,
  tangent: Vector3,
  outward: Vector3,
  up: Vector3,
  maxTileSideM: Metres = 240,
): SeededWallTile[] {
  const frame = { originM, tangent, outward, up };
  const nz = Math.max(1, Math.ceil(record.wallHeightM / Math.max(maxTileSideM, 4)));
  const sideM = record.wallHeightM / nz;
  const ns = Math.max(1, Math.ceil(record.wallLengthM / sideM));
  const out: SeededWallTile[] = [];
  const sampleCount = 5;

  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < ns; i++) {
      const s0 = i * sideM;
      const z0 = j * sideM;
      const stepM = sideM / (sampleCount - 1);
      const cellM = Math.max(0.25, sideM * 0.25);
      const pts: Vector3[] = [];
      let snowSum = 0;
      for (let jj = 0; jj < sampleCount; jj++) {
        for (let ii = 0; ii < sampleCount; ii++) {
          const alongM = s0 + ii * stepM;
          const heightM = z0 + jj * stepM;
          const sample = rockWallSurfaceSampleAt(record, alongM, heightM, cellM);
          pts.push(sheetPointBodyM(frame, alongM, sample.coarseLoweredOutM, heightM));
          snowSum += sample.weathering.snowShare;
        }
      }
      const midAxis = (axis: 0 | 1 | 2) => {
        let low = Infinity;
        let high = -Infinity;
        for (const pt of pts) {
          if (pt[axis] < low) low = pt[axis];
          if (pt[axis] > high) high = pt[axis];
        }
        return 0.5 * (low + high);
      };
      const mid: Vector3 = [midAxis(0), midAxis(1), midAxis(2)];
      const rel = (idx: number): Vector3 => [
        pts[idx]![0] - mid[0],
        pts[idx]![1] - mid[1],
        pts[idx]![2] - mid[2],
      ];
      let reachM = 0;
      for (const pt of pts) {
        const distM = Math.hypot(pt[0] - mid[0], pt[1] - mid[1], pt[2] - mid[2]);
        if (distM > reachM) reachM = distM;
      }
      out.push({
        kind: 'seeded',
        record,
        wall,
        s0,
        z0,
        sideM,
        mid,
        reachM: reachM + 0.2 * sideM,
        corners: [
          rel(0),
          rel(sampleCount - 1),
          rel(sampleCount * (sampleCount - 1)),
          rel(sampleCount * sampleCount - 1),
        ],
        snow: snowSum / pts.length,
        originM,
        tangent,
        outward,
        up,
      });
    }
  }
  return out;
}

export function seededWallMesh(tile: SeededWallTile, subdivisions: number): Made {
  const stepM = tile.sideM / subdivisions;
  const gridM = subdivisions + 2;
  const padded = gridM + 2;
  const cellM = Math.max(0.01, stepM);
  const pos = new Float64Array(padded * padded * 3);
  const crack = new Float32Array(padded * padded);
  const wet = new Float32Array(padded * padded);
  const lichen = new Float32Array(padded * padded);
  const snow = new Float32Array(padded * padded);

  for (let j = 0; j < padded; j++) {
    const heightM = tile.z0 + (j - 1.5) * stepM;
    for (let i = 0; i < padded; i++) {
      const alongM = tile.s0 + (i - 1.5) * stepM;
      const sample = rockWallSurfaceSampleAt(tile.record, alongM, heightM, cellM, false);
      const idx = j * padded + i;
      const pt = sheetPointBodyM(tile, alongM, sample.coarseLoweredOutM, heightM);
      pos[idx * 3] = pt[0];
      pos[idx * 3 + 1] = pt[1];
      pos[idx * 3 + 2] = pt[2];
      crack[idx] = Math.min(1, Math.max(0, 1 - sample.solid.edgeM / Math.max(0.08, 2 * cellM)));
      wet[idx] = Math.max(sample.weathering.waterStreakShare, sample.weathering.wetShare * 0.75);
      lichen[idx] = sample.weathering.lichenShare;
      snow[idx] = sample.weathering.snowShare;
    }
  }

  const words = new Uint32Array(gridM * gridM * WORDS);
  const floats = new Float32Array(words.buffer);
  const index = new Uint32Array((gridM - 1) * (gridM - 1) * 6);
  const at = (i: number, j: number, axis: number) => pos[((j + 1) * padded + i + 1) * 3 + axis]!;

  for (let j = 0; j < gridM; j++) {
    for (let i = 0; i < gridM; i++) {
      const outOffset = (j * gridM + i) * WORDS;
      const ax = at(i + 1, j, 0) - at(i - 1, j, 0);
      const ay = at(i + 1, j, 1) - at(i - 1, j, 1);
      const az = at(i + 1, j, 2) - at(i - 1, j, 2);
      const bx = at(i, j + 1, 0) - at(i, j - 1, 0);
      const by = at(i, j + 1, 1) - at(i, j - 1, 1);
      const bz = at(i, j + 1, 2) - at(i, j - 1, 2);
      const nx = ay * bz - az * by;
      const ny = az * bx - ax * bz;
      const nz = ax * by - ay * bx;
      const nLen = Math.hypot(nx, ny, nz);
      floats[outOffset] = at(i, j, 0) - tile.mid[0];
      floats[outOffset + 1] = at(i, j, 1) - tile.mid[1];
      floats[outOffset + 2] = at(i, j, 2) - tile.mid[2];
      words[outOffset + 3] = packNormal(
        nLen > 1e-9 ? [nx / nLen, ny / nLen, nz / nLen] : [tile.outward[0], tile.outward[1], tile.outward[2]],
      );
      const sampleIdx = (j + 1) * padded + i + 1;
      const rByte = toByte(crack[sampleIdx]!);
      const gByte = toByte(wet[sampleIdx]!);
      const bByte = toByte(lichen[sampleIdx]!);
      const aByte = toByte(snow[sampleIdx]!);
      words[outOffset + 4] = (rByte | (gByte << 8) | (bByte << 16) | (aByte << 24)) >>> 0;
    }
  }

  let writeIdx = 0;
  for (let j = 0; j + 1 < gridM; j++) {
    for (let i = 0; i + 1 < gridM; i++) {
      const base = j * gridM + i;
      index.set([base, base + 1, base + gridM, base + 1, base + gridM + 1, base + gridM], writeIdx);
      writeIdx += 6;
    }
  }
  return { index, words };
}

export function* seededTilesInCell(
  ctx: PlaceContext,
  cell: Cell,
): Iterable<{ n: number; place: { frame: string; offset: [number, number, number]; turn: Quat }; data: SeededWallTile }> {
  const body = ctx.body;
  if (!body || !body.land || body.land.small || body.land.made) return;

  const mid = cellMiddle(cell, body.radiusM);
  const up = plumbUp(body.land.datum, unit(mid.dir));
  const east = across(up);
  const north = cross(up, east);
  const spanM = Math.max(20, mid.reachM * 1.4);
  const stepM = spanM / (GRID_STEPS - 1);

  const heights = new Float64Array(GRID_STEPS * GRID_STEPS);
  let lowM = Infinity;
  let highM = -Infinity;
  for (let j = 0; j < GRID_STEPS; j++) {
    const v = j / (GRID_STEPS - 1);
    for (let i = 0; i < GRID_STEPS; i++) {
      const u = i / (GRID_STEPS - 1);
      const dir = inCell(cell, u, v);
      const h = ctx.fields.at('land.relief', { body: body.id, dir, radiusM: body.radiusM });
      heights[j * GRID_STEPS + i] = h;
      if (h < lowM) lowM = h;
      if (h > highM) highM = h;
    }
  }

  const reliefM = highM - lowM;
  if (!(reliefM >= 14)) return;

  let steepest = 0;
  let bestI = 2;
  let bestJ = 2;
  let bestGx = 1;
  let bestGy = 0;
  for (let j = 0; j < GRID_STEPS; j++) {
    const jLo = Math.max(0, j - 1);
    const jHi = Math.min(GRID_STEPS - 1, j + 1);
    for (let i = 0; i < GRID_STEPS; i++) {
      const iLo = Math.max(0, i - 1);
      const iHi = Math.min(GRID_STEPS - 1, i + 1);
      const gx = (heights[j * GRID_STEPS + iHi]! - heights[j * GRID_STEPS + iLo]!) / ((iHi - iLo) * stepM);
      const gy = (heights[jHi * GRID_STEPS + i]! - heights[jLo * GRID_STEPS + i]!) / ((jHi - jLo) * stepM);
      const slope = Math.hypot(gx, gy);
      if (slope > steepest) {
        steepest = slope;
        bestI = i;
        bestJ = j;
        bestGx = gx;
        bestGy = gy;
      }
    }
  }

  if (steepest < 0.45) return;

  const gradLen = Math.max(1e-6, Math.hypot(bestGx, bestGy));
  const outward = unit(add(scale(east, -bestGx / gradLen), scale(north, -bestGy / gradLen)));
  const tangent = unit(cross(up, outward));
  const wallHeightM = clamp(reliefM * 0.78, 12, 900);
  const wallLengthM = clamp(spanM * 0.85, 40, 2400);
  const centerDir = inCell(cell, bestI / (GRID_STEPS - 1), bestJ / (GRID_STEPS - 1));
  const footMidM = placedOver(body, [...centerDir], lowM);
  const originM = add(footMidM, scale(tangent, -0.5 * wallLengthM));

  const cellHash = hash(ctx.seed, cell.at[1] * 31 + cell.at[2], cell.at[0] + 19);
  const hasOcean = !!body.land.planet;
  const nearSea = hasOcean && lowM <= 22 && highM >= -6;
  const tectonicRoll = bit(cellHash, 0);
  const edge = nearSea && tectonicRoll > 0.72
    ? 'spreading'
    : reliefM > 280
      ? 'meeting'
      : steepest > 1.15
        ? 'sliding'
        : 'none';

  const history: WorldRockHistory = {
    heightM: lowM,
    wallHeightM,
    wallLengthM,
    slopeTan: Math.max(steepest, 0.75),
    looseM: clamp(1.4 - 0.6 * steepest, 0.1, 3.0),
    incisionM: reliefM * (nearSea ? 0.25 : 0.65),
    flowM3S: hasOcean ? 1.5 + 12 * bit(cellHash, 10) : 0,
    edge,
    edgeM: edge === 'none' ? 5e5 : 1.5e4 + 6e4 * bit(cellHash, 20),
    heatWm2: edge === 'spreading' ? 0.22 : 0.065 + 0.03 * bit(cellHash, 5),
    crustMyr: 40 + 420 * bit(cellHash, 15),
    continental: !nearSea || bit(cellHash, 8) > 0.35,
    nearVent: edge === 'spreading' && bit(cellHash, 12) > 0.5,
    rockId: nearSea ? (edge === 'spreading' ? 'basalt' : 'chalk') : reliefM > 320 ? 'schist' : bit(cellHash, 3) < 0.45 ? 'sandstone' : 'limestone',
    annualRainMYr: hasOcean ? 0.35 + 1.4 * bit(cellHash, 18) : 0.02,
    rainMmH: hasOcean ? 0.4 * bit(cellHash, 22) : 0,
    relativeHumidity: hasOcean ? 0.45 + 0.4 * bit(cellHash, 25) : 0.05,
    wetShare: hasOcean ? sat(0.2 + 0.5 * bit(cellHash, 2)) : 0,
    kelvin: hasOcean ? clamp(296 - 0.0065 * Math.max(0, lowM) - 34 * Math.abs(up[2]), 245, 315) : 230,
    snowCover: hasOcean ? sat((Math.abs(up[2]) - 0.55) * 1.4 + (lowM - 1600) / 1400) : 0,
    isSea: nearSea,
    seaLevelM: 0,
    windSpeedMS: hasOcean ? 5 + 9 * bit(cellHash, 14) : 2,
  };

  const built = rockFaceFromHistory(ctx.seed ^ cellHash, `${body.id}>ground ${cell.at[0]}/${cell.level}/${cell.at[1]}/${cell.at[2]}`, history);
  if (!built.ok) return;

  const tiles = seededWallTilesFromRecord(built.value, cell.at[0], originM, tangent, outward, up, 240);
  for (const [nth, tile] of tiles.entries()) {
    if (!(len(tile.mid) > 0)) continue;
    yield {
      n: nth,
      place: { frame: cell.frame, offset: [tile.mid[0], tile.mid[1], tile.mid[2]], turn: IDENTITY_QUAT },
      data: tile,
    };
  }
}
