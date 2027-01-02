import type { Vector3 } from '../../../../core/math/vec';
import { broken } from '../../../../core/result';
import { DEPTH_RAMP, FLOW_RAMP, SIGNED_RAMP, ZONE_PALETTE, packRgba, sampleRamp } from '../../../../makers/land/waters/debug/map';
import { clipWet, levelWith } from '../shore-clip';
import type { FlatScene } from '../../debug-picture/scene';
import type { WaterTile } from '../tile';

export type DrawView = 'surface' | 'depth' | 'flow' | 'waves' | 'light' | 'ice' | 'foam';

export function waterView(view: string | undefined): DrawView | undefined {
  const [system, name] = view?.split('/') ?? [];
  if (system !== 'waters') return;
  switch (name) {
    case 'surface': case 'depth': case 'flow': case 'waves': case 'light': case 'ice': case 'foam':
      return name;
  }
}

export function enteringLightNmgy(corner: WaterTile['corners'][number]): number {
  if (corner.clearanceM <= 0) return 0;
  if (!corner.light) return broken('Read light at each wet corner before drawing the light view');
  return corner.light.throughDirectNmgy[1];
}

const grey = (share: number) => packRgba(share, share, share);

function colour(corner: WaterTile['corners'][number], view: DrawView, brightestNmgy: number): number {
  const { reading: water } = corner;
  switch (view) {
    case 'light': return sampleRamp(FLOW_RAMP, brightestNmgy > 0 ? enteringLightNmgy(corner) / brightestNmgy : 0);
    case 'surface': return packRgba(...ZONE_PALETTE[water.column.zone]);
    case 'ice': return grey(water.iceCoverShare);
    case 'foam': return grey(water.wave.foamShare);
    // source: depth legend spans 1, 10, 100, 1000 and 10,000 m
    case 'depth': return sampleRamp(DEPTH_RAMP, Math.log10(Math.max(1, water.depthM)) / 4);
    // source: flow legend spans 0.01, 0.1, 1 and 10 m/s
    case 'flow': return sampleRamp(FLOW_RAMP, (2 + Math.log10(Math.max(0.01, water.flowSpeedMS))) / 3);
    case 'waves': return sampleRamp(SIGNED_RAMP, 0.5 + 0.5 * Math.sign(water.wave.heightM) *
      Math.min(1, Math.abs(water.wave.heightM) / Math.max(Number.EPSILON, water.wave.significantHeightM)));
  }
}

export function drawWaterTile(out: FlatScene, frame: number, tile: WaterTile, pointsM: readonly Vector3[], view: DrawView, brightestNmgy = 0) {
  clipWet<Vector3>(tile, pointsM, (at, wet) => tile.corners[at]!.clearanceM > 0 ? pointsM[at]! : levelWith(pointsM, at, wet), (_a, _b, _share, pointM) => pointM, (a, b, c, wet) =>
    out.triangle(frame, a, b, c, colour(tile.corners[wet]!, view, brightestNmgy)));
}
