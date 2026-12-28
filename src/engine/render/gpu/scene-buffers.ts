import type { Vec3 } from '../../../makers/cosmos/galaxy/scene/deformation';

// source: ABI v2 metaFrame, high and low camera offsets in parsecs, lo = f32(camera − f32(camera))
export interface FrameTableEntry {
  readonly rotation: readonly [Readonly<Vec3>, Readonly<Vec3>, Readonly<Vec3>];
  readonly cameraHi: Readonly<Vec3>;
  readonly cameraLo: Readonly<Vec3>;
}

export interface PointSource {
  readonly positionPx: readonly [number, number];
  readonly fluxNmgy: Readonly<Vec3>;
}

export const FrameTableWord = { rotation: 0, cameraHi: 12, cameraLo: 16 } as const;
export const FRAME_TABLE_ENTRY_FLOATS = 20;
export const FRAME_TABLE_ENTRY_BYTES = FRAME_TABLE_ENTRY_FLOATS * Float32Array.BYTES_PER_ELEMENT;

export const PointSourceWord = { positionPx: 0, fluxNmgy: 4 } as const;
export const POINT_SOURCE_FLOATS = 8;
export const POINT_SOURCE_BYTES = POINT_SOURCE_FLOATS * Float32Array.BYTES_PER_ELEMENT;
