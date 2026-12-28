import { packOld } from './dress/pass';
import { type Part, matsOf, placeOn } from './mesh';
import type { LaidMaterial, LaidMesh, LaidScene, Rows, Vector3 } from './scene';

export type Source = { ask: unknown; parts: readonly Part[] } | { cut: unknown; cellsM: readonly number[] };
export interface Shape { of: Source; mid: Vector3; half: Vector3; mats: readonly number[] }
export interface Copy { m: Rows; tint: Vector3 }
export interface Laid { shape: Shape; copies: readonly Copy[] }

const SMALL = 3000, SQUARE_M = 7;
const UNIT: Rows = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

function shapeOf(ask: unknown, meshes: readonly LaidMesh[], materials: readonly LaidMaterial[], parts: Part[]): Shape {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const q of parts) {
    const M = meshes[q.mesh]!;
    for (let i = 0; i < M.corners; i++) {
      const a = 3 * i, p = q.m ? placeOn(q.m, M.p[a]!, M.p[a + 1]!, M.p[a + 2]!) : [M.p[a]!, M.p[a + 1]!, M.p[a + 2]!];
      for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c]!, p[c]!); hi[c] = Math.max(hi[c]!, p[c]!); }
    }
  }
  return {
    of: { ask, parts },
    mid: [(lo[0]! + hi[0]!) / 2, (lo[1]! + hi[1]!) / 2, (lo[2]! + hi[2]!) / 2],
    half: [(hi[0]! - lo[0]!) / 2, (hi[1]! - lo[1]!) / 2, (hi[2]! - lo[2]!) / 2],
    mats: matsOf(parts.map(q => meshes[q.mesh]!)).flatMap(n => packOld(materials[n]!)),
  };
}

export function shapesOf(ask: unknown, { meshes, materials, copies }: LaidScene): Laid[] {
  const by = new Map<number, Copy[]>(), out: Laid[] = [], squares = new Map<string, Part[]>();
  for (const { mesh, m, tint } of copies) if (meshes[mesh]!.triangles) (by.get(mesh) ?? by.set(mesh, []).get(mesh)!).push({ m, tint });
  for (const [mesh, l] of by) {
    const M = meshes[mesh]!, c = l[0]!;
    if (l.length > 1 || M.triangles >= SMALL || M.data) { out.push({ shape: shapeOf(ask, meshes, materials, [{ mesh }]), copies: l }); continue; }
    const key = `${Math.floor(c.m[3]! / SQUARE_M)},${Math.floor(c.m[7]! / SQUARE_M)},${matsOf([M]).join()}`;
    (squares.get(key) ?? squares.set(key, []).get(key)!).push({ mesh, m: c.m, tint: c.tint });
  }
  for (const l of squares.values()) out.push({ shape: shapeOf(ask, meshes, materials, l), copies: [{ m: UNIT, tint: [1, 1, 1] }] });
  return out;
}

export const cutShape = (cut: unknown, cellsM: readonly number[], mid: Vector3, half: Vector3, material: LaidMaterial): Shape =>
  ({ of: { cut, cellsM }, mid, half, mats: packOld(material) });
