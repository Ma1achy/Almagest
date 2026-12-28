// source: cloud/variety-2 tools/variety
import data from './shells.json';
import { broken } from '../../../../core/result';
import { shellRows } from './vectors';
import type { Shell } from '../../../../makers/cosmos/galaxy/physics/remnant/population';
import type { Vector3 } from '../types';

export type ShellStudyId = keyof typeof data;
export const isShellStudy = (id: string): id is ShellStudyId => Object.hasOwn(data, id);
const mix = (h: number) => { h = Math.imul(h ^ h >>> 16, 0x7feb352d); h = Math.imul(h ^ h >>> 15, 0x846ca68b); return (h ^ h >>> 16) >>> 0; };
const cross = (a: Vector3, b: Vector3): Vector3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function look(id: ShellStudyId): { view: Vector3; up: Vector3 } {
  const seed = Number(/\d+/.exec(data[id].shells[0]!.id)![0]),
    u = (k: number) => mix(seed + 977 * (k + 1)) / 2 ** 32,
    z = 2 * u(0) - 1,
    a = 2 * Math.PI * u(1),
    q = Math.sqrt(1 - z * z),
    roll = 2 * Math.PI * u(2);
  const view: Vector3 = [q * Math.cos(a), q * Math.sin(a), z],
    l = Math.hypot(view[0], view[1]) || 1,
    x: Vector3 = [-view[1] / l, view[0] / l, 0],
    w = cross(view, x),
    right = x.map((v, i) => Math.cos(roll) * v + Math.sin(roll) * w[i]!) as Vector3;
  return { view, up: cross(right, view) };
}
export interface PlacedShell { shell: Shell; at: Vector3 }
export function shellStudy(id: ShellStudyId, pc: number): PlacedShell[] {
  const checked = shellRows(data[id].shells);
  if (!checked.ok) return broken(`Give all vectors of '${checked.error.id}' three finite components`);
  const shells = checked.value, first = shells[0]!.centre, { view } = look(id);
  const at: Vector3 = [8200 / pc, 0, (view[2] < 0 ? -3000 : 3000) / pc];
  return shells.map(shell => ({ shell, at: at.map((x, i) => x + shell.centre[i]! - first[i]!) as Vector3 }));
}
export function shellLook(id: ShellStudyId, pc: number, fovDeg: number) {
  const { view, up } = look(id), [{ shell, at }] = shellStudy(id, pc) as [PlacedShell], far = 1.3 * shell.radiusPc / pc / Math.tan(fovDeg * Math.PI / 360);
  return { ahead: view, up, eye: at.map((x, i) => x - far * view[i]!) as Vector3 };
}
