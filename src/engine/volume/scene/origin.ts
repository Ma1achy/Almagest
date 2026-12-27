/**
 * The camera origin in the tree (docs/nested-frames.md): per frame, each
 * system's transform relative to the origin and its anchor rows. The tree,
 * its bricks and its tables never move; only these do, and only the march
 * reads them. Fills use the tree's own transforms, so no cached page
 * depends on where the camera was.
 */
import { CLOUDS_BACK_KPC, CLOUDS_HEIGHT } from '../../../makers/galaxy/generator';
import { smoothstep01 } from '../../../makers/galaxy/subsystems/galaxy-field';
import { dustAnchor } from '../../../makers/galaxy/physics/dust/anchor';
import { vtCellSize } from '../../../universe/web/lattice';
import { VT_ANCHOR_ROWS, VT_SYSTEM_FLOATS, VtSysRow, VtSystemFloat } from '../layout';
import { at, childFrame, convert, type Frame, type Vec3 } from '../../../core/camera/frames';
import type { VtPlace } from '../../../makers/galaxy/scene/placement';

/** vt-traverse.wgsl VT_ANCHOR_LEVEL: cells of 1.5e-6 local units, exact out to 800. */
export const VT_ANCHOR_LEVEL = 20;

/** Integers travel in float rows. The bias keeps their bits off the NaN and denormal patterns. */
export const CELL_BIAS = 0x40000000;
const CELL_MAX = 0x1fffffff;
/** x = cell * edge + rest. Cells saturate; the remainder then carries the excess at f32 precision. */
export function splitCell(x: number, edge = 1): { cell: number; rest: number } {
  const cell = Math.min(CELL_MAX, Math.max(-CELL_MAX, Math.floor(x / edge)));
  return { cell, rest: x - cell * edge };
}

/** A galaxy's frame inside the scene's. */
export function placedFrame(scene: Frame, place: VtPlace, id: string): Frame {
  return childFrame(scene, { id, kind: 'galaxy', unitPc: scene.unitPc * place.scale, offset: [...place.centre], rotation: place.rotation });
}

/** The origin (scene units) in a galaxy's frame, in doubles. */
export const originIn = (scene: Frame, galaxy: Frame, origin: Vec3): Vec3 => convert(at(scene, origin), galaxy).offset;

/** The systems buffer for world points that are offsets from `origin`. */
export function viewSystems(systems: Float32Array, places: readonly VtPlace[], local: readonly Vec3[], origin: Vec3): Float32Array {
  const out = new Float32Array(systems.length);
  // Copy bits: the integer fields must not pass through a float.
  new Uint32Array(out.buffer).set(new Uint32Array(systems.buffer, systems.byteOffset, systems.length));
  places.forEach((p, i) => {
    out.set(local[i]!, i * VT_SYSTEM_FLOATS + VtSystemFloat.localFromView + 12);
    out.set(p.centre.map((c, k) => c - origin[k]!), i * VT_SYSTEM_FLOATS + VtSystemFloat.viewFromLocal + 12);
  });
  return out;
}

/**
 * The row `afar` for an eye in the galaxy's frame, kpc: gas back in the map over what its dense clouds have left, and the share of the bodies that is
 * gone. The two add up to the same dust. Height counts CLOUDS_HEIGHT times: a cloud reads as a round spot sooner to an eye over the dust than to one in it.
 */
export function cloudsAt(lent: number, eye: readonly number[]): [number, number] {
  const gone = lent > 0 ? smoothstep01(...CLOUDS_BACK_KPC, Math.hypot(eye[0]!, eye[1]!, CLOUDS_HEIGHT * eye[2]!)) : 0;
  return [lent * gone, gone];
}

/** Anchor rows of one system (VtSysRow.anchor), from its table block, and the origin and the eye in its frame: round a galaxy seen whole the origin is the point looked at, and the eye far off. */
export function systemAnchor(sysRows: Float32Array, local: Vec3, eye: Vec3 = local): Float32Array {
  const row = (r: number, n = 1) => sysRows.subarray(4 * r, 4 * (r + n));
  const [winding, maxR, kpcPerUnit] = row(VtSysRow.misc);
  const out = new Float32Array(4 * VT_ANCHOR_ROWS), bits = new Uint32Array(out.buffer);
  out.set(dustAnchor(row(VtSysRow.fieldScale, 8), { knots: row(VtSysRow.shear, 4), winding: winding!, maxR: maxR! }, local));
  // The shader's lattice is f32(CLIPMAP_CELL) times powers of two.
  const edge = Math.fround(vtCellSize(1)) * 2 ** (1 - VT_ANCHOR_LEVEL), b = 4 * (VtSysRow.cell - VtSysRow.anchor), rest0 = 4 * (VtSysRow.cellRest - VtSysRow.anchor);
  local.forEach((x, i) => {
    const { cell, rest } = splitCell(x, edge);
    bits[b + i] = cell + CELL_BIAS;
    out[rest0 + i] = rest;
  });
  out.set(cloudsAt(row(VtSysRow.afar)[0]!, eye.map(x => x * kpcPerUnit!)), 4 * (VtSysRow.afar - VtSysRow.anchor));
  return out;
}
