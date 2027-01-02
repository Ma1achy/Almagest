import type { Vector3 } from '../../../core/math/vec';
import { succeeded } from '../../../core/result';
import { packRgba } from '../../../makers/land/waters/debug/map';
import type { WaterReading } from '../../../makers/land/waters/face';
import type { Waters } from '../../../makers/land/waters/gives';
import type { Answer, Spot } from '../../../universe/address/faces';
import type { GroundSamples } from '../matter/gives';
import { waterTile } from '../waters/tile';

export interface BedSample {
  pointM: Vector3;
  colour: number;
  cellM: number;
}

export interface WaterColumn {
  depthM: number;
  iceThicknessM: number;
  iceTransmissionShare: number;
  surfaceBlueGreenRedWm2: readonly number[];
  bedBlueGreenRedWm2: readonly number[];
  transmissionRgb?: Vector3;
}

export function waterColumn(waters: Waters, spot: Spot, reading: Pick<WaterReading, 'depthM' | 'iceThicknessM' | 'ice' | 'column'>): Answer<WaterColumn> {
  const bed = waters.at({ ...spot, heightM: -reading.depthM });
  if (!bed.ok) return bed;
  const top = reading.column.optics.blueGreenRedWm2;
  const bottom = bed.value.column.optics.blueGreenRedWm2;
  const iceTransmissionShare = reading.ice.lightTransmissionShare;
  const through = (band: 0 | 1 | 2) => iceTransmissionShare * bottom[band] / top[band];
  const column: WaterColumn = {
    depthM: reading.depthM, iceThicknessM: reading.iceThicknessM, iceTransmissionShare,
    surfaceBlueGreenRedWm2: top, bedBlueGreenRedWm2: bottom,
  };
  if (top.every(flux => flux > 0)) column.transmissionRgb = [through(2), through(1), through(0)];
  return succeeded(column);
}

export function bedTransmission(page: GroundSamples, waters: Waters): Answer<BedSample[]> {
  const spots: Spot[] = [];
  const tile = waterTile(page, {
    at(spot) {
      spots.push(spot);
      return waters.at(spot);
    },
  });
  if (!tile.ok) return tile;
  const samples: BedSample[] = [];
  for (const [index, { reading, clearanceM }] of tile.value.corners.entries()) {
    if (clearanceM <= 0) continue;
    const spot = spots[index]!;
    const column = waterColumn(waters, spot, reading);
    if (!column.ok) return column;
    if (!column.value.transmissionRgb) continue;
    const colour = packRgba(...column.value.transmissionRgb);
    samples.push({ pointM: tile.value.pointsM[index]!, colour, cellM: spot.cellM });
  }
  return succeeded(samples);
}
