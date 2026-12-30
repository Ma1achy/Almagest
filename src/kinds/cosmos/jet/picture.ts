import { across, cross, scale, unit } from '../../../core/math/vec';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { VtPrimKind } from '../../../engine/render/volume/layout';
import type { VtPrimSource } from '../../../engine/render/volume/prim-source';
import { jetLightPictureItems, type LightPictureItems } from '../../../makers/cosmos/jets/march';
import type { JetSystemRecord } from '../../../makers/cosmos/jets/record';
import type { StoredFlowPiece } from '../../../makers/cosmos/jets/stored-flow';
import { flowSpectrumIndex } from '../../../makers/cosmos/galaxy/physics/gas/flow/spectra';

// source: flow.wgsl FlRecord struct layout (10 vec4f = 40 floats = 160 bytes per stored flow record).
export const FLOW_RECORD_FLOATS = 40;
export const FLOW_RECORD_BYTES = FLOW_RECORD_FLOATS * 4;

export interface PackedStoredFlowGpu {
  readonly recordFloats: Float32Array;
  readonly dims: readonly [number, number, number];
  readonly blockDims: readonly [number, number, number];
  readonly mipsRgba8: readonly Uint8Array[];
  readonly clearanceMapR8: Uint8Array;
}

export function packStoredFlowGpu(
  piece: StoredFlowPiece,
  options: {
    readonly originScene?: Vec3;
    readonly axis?: Vec3;
    readonly lengthScene?: number;
    readonly dustScale?: number;
  } = {},
): PackedStoredFlowGpu {
  const axisX = unit(options.axis ?? [1, 0, 0]);
  const axisY = across(axisX);
  const axisZ = cross(axisX, axisY);
  const [nx, ny, nz] = piece.header.dims;
  const origin = options.originScene ?? [0, 0, 0];
  const cellScale = (options.lengthScene ?? nx) / nx;
  const recordFloats = new Float32Array(FLOW_RECORD_FLOATS);
  recordFloats.set([origin[0], origin[1], origin[2], cellScale], 0);
  recordFloats.set([axisX[0], axisX[1], axisX[2], piece.header.star[0]], 4);
  recordFloats.set([axisY[0], axisY[1], axisY[2], piece.header.star[1]], 8);
  recordFloats.set([axisZ[0], axisZ[1], axisZ[2], piece.header.star[2]], 12);
  recordFloats.set([nx, ny, nz, piece.header.levels], 16);
  recordFloats.set([piece.header.decades, options.dustScale ?? piece.header.dust, flowSpectrumIndex(piece.header.spectrum), 0], 20);
  recordFloats.set([piece.header.share[0], piece.header.share[1], piece.header.share[2], 0], 24);
  recordFloats.set([piece.header.lines[0], piece.header.lines[1], piece.header.lines[2], 0], 28);
  recordFloats.set([piece.blockDims[0], piece.blockDims[1], piece.blockDims[2], 0], 32);
  recordFloats.set([0, 0, 0, 0], 36);

  const count = piece.fineClearance.length;
  const clearanceMapR8 = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    clearanceMapR8[i] = ((piece.coarseClearance[i]! & 0x0f) << 4) | (piece.fineClearance[i]! & 0x0f);
  }
  return {
    recordFloats,
    dims: piece.header.dims,
    blockDims: piece.blockDims,
    mipsRgba8: piece.levels.map(l => l.texels),
    clearanceMapR8,
  };
}

// source: engine/render/volume/layout.ts VtPrimKind.FLOW, builds octree volume prim sources for one-march integration.
export function jetVolumePrims(
  record: JetSystemRecord,
  centreScene: Vec3,
  unitToScene: number,
  recordIndex = 0,
): readonly VtPrimSource[] {
  const reachScene = record.reachUnit * unitToScene;
  const axisX = unit(record.axis);
  const axisY = across(axisX);
  const axisZ = cross(axisX, axisY);
  const lo: [number, number, number] = [centreScene[0] - reachScene, centreScene[1] - reachScene, centreScene[2] - reachScene];
  const hi: [number, number, number] = [centreScene[0] + reachScene, centreScene[1] + reachScene, centreScene[2] + reachScene];
  const prims: VtPrimSource[] = [{
    kind: VtPrimKind.FLOW,
    centre: [centreScene[0], centreScene[1], centreScene[2]],
    rows: [
      scale(axisX, reachScene),
      scale(axisY, reachScene * 0.35),
      scale(axisZ, reachScene * 0.35),
    ],
    params: [recordIndex, reachScene, record.causes.luminosityW, record.domain === 'young-star' ? 0 : 1],
    params2: [record.causes.breakHeadGHz, record.causes.breakCoreGHz, record.causes.magneticMicroG, record.dustRing?.torusCover ?? 0],
    lo,
    hi,
  }];
  return prims;
}

export function jetLightPicture(
  record: JetSystemRecord,
  distanceM: number,
  focalPx: number,
): LightPictureItems {
  return jetLightPictureItems(record, { distanceM, focalPx });
}
