import { add, mix, sub, type Vector3 } from '../../../core/math/vec';
import { broken } from '../../../core/result';
import { DEPTH_RAMP, FLOW_RAMP, SIGNED_RAMP, ZONE_PALETTE, packRgba, sampleRamp } from '../../../makers/land/waters/debug/map';
import { gridFaces, GROUND_SIDE } from '../debug-picture/sphere';
import type { FlatScene } from '../debug-picture/scene';
import type { WaterTile } from './tile';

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
  const { corners } = tile;
  const shore = (corner: number) => add(tile.groundM[corner]!, sub(pointsM[corner]!, tile.pointsM[corner]!));
  gridFaces(GROUND_SIDE, (a, b, c) => {
    const triangle = [a, b, c];
    const wet = triangle.find(at => corners[at]!.clearanceM > 0);
    if (wet === undefined) return;
    const clipped: Vector3[] = [];
    for (let i = 0; i < triangle.length; i++) {
      const at = triangle[i]!, next = triangle[(i + 1) % triangle.length]!;
      const depthM = corners[at]!.clearanceM, nextDepthM = corners[next]!.clearanceM;
      const inside = depthM > 0;
      if (inside) clipped.push(pointsM[at]!);
      if (inside !== (nextDepthM > 0)) {
        clipped.push(mix(shore(at), shore(next), depthM / (depthM - nextDepthM)));
      }
    }
    const ink = colour(corners[wet]!, view, brightestNmgy);
    for (let i = 1; i + 1 < clipped.length; i++) out.triangle(frame, clipped[0]!, clipped[i]!, clipped[i + 1]!, ink);
  });
}
