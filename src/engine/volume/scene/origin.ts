import { CLOUDS_BACK_KPC, CLOUDS_HEIGHT } from '../../../makers/galaxy/generator';
import { smoothstep01 } from '../../../makers/galaxy/subsystems/galaxy-field';
import { dustAnchor } from '../../../makers/galaxy/physics/dust/anchor';
import { latticeLayout, vtCellSize } from '../../../universe/web/lattice';
import { VT_ANCHOR_ROWS, VT_SYSTEM_FLOATS, VtSysRow, VtSystemFloat } from '../layout';
import { positionAt, childFrame, convert, type Frame, type Vec3 } from '../../../core/camera/frames';
import type { VtPlace } from '../../../makers/galaxy/scene/placement';

export const { VT_ANCHOR_LEVEL } = latticeLayout;

export const CELL_BIAS = 0x40000000;
const CELL_MAX = 0x1fffffff;
export function splitCell(x: number, edge = 1): { cell: number; rest: number } {
  const cell = Math.min(CELL_MAX, Math.max(-CELL_MAX, Math.floor(x / edge)));
  return { cell, rest: x - cell * edge };
}

export function placedFrame(scene: Frame, place: VtPlace, id: string): Frame {
  return childFrame(scene, { id, kind: 'galaxy', unitPc: scene.unitPc * place.scale, offset: [...place.centre], rotation: place.rotation });
}

export const originIn = (scene: Frame, galaxy: Frame, origin: Vec3): Vec3 => convert(positionAt(scene, origin), galaxy).offset;

export function viewSystems(systems: Float32Array, places: readonly VtPlace[], local: readonly Vec3[], origin: Vec3): Float32Array {
  const out = new Float32Array(systems.length);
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

export function systemAnchor(sysRows: Float32Array, local: Vec3, eye: Vec3 = local): Float32Array {
  const row = (r: number, n = 1) => sysRows.subarray(4 * r, 4 * (r + n));
  const [winding, maxR, kpcPerUnit] = row(VtSysRow.misc);
  const out = new Float32Array(4 * VT_ANCHOR_ROWS), bits = new Uint32Array(out.buffer);
  out.set(dustAnchor(row(VtSysRow.fieldScale, 8), { knots: row(VtSysRow.shear, 4), winding: winding!, maxR: maxR! }, local));
  const edge = Math.fround(vtCellSize(1)) * 2 ** (1 - VT_ANCHOR_LEVEL), b = 4 * (VtSysRow.cell - VtSysRow.anchor), rest0 = 4 * (VtSysRow.cellRest - VtSysRow.anchor);
  local.forEach((x, i) => {
    const { cell, rest } = splitCell(x, edge);
    bits[b + i] = cell + CELL_BIAS;
    out[rest0 + i] = rest;
  });
  out.set(cloudsAt(row(VtSysRow.afar)[0]!, eye.map(x => x * kpcPerUnit!)), 4 * (VtSysRow.afar - VtSysRow.anchor));
  return out;
}
