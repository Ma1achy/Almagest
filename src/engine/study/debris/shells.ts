/**
 * Remnants and wind bubbles of the old sheets as the engine's own shells (kinds/remnant/maps.gpu.ts): each is the old scene's record (tools/variety of
 * cloud/variety-2), built in the gas where it stood and shown high beside the disc, against the empty sky. Their shapes follow today's build, which came
 * after those sheets, and today's dust field. The old records' one channel of low ions is halved between [N II] and [S II], and a bubble's skin joins its shell.
 */
import data from './shells.json';
import type { Shell } from '../../../kinds/remnant/population';
import type { V3 } from '../types';

export type ShellStudyId = keyof typeof data;
export const isShellStudy = (id: string): id is ShellStudyId => Object.hasOwn(data, id);
const mix = (h: number) => { h = Math.imul(h ^ h >>> 16, 0x7feb352d); h = Math.imul(h ^ h >>> 15, 0x846ca68b); return (h ^ h >>> 16) >>> 0; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** The way the old sheet looked at it (scene.ts), and up in its picture. */
function look(id: ShellStudyId): { view: V3; up: V3 } {
  const seed = Number(/\d+/.exec(data[id].shells[0]!.id)![0]), u = (k: number) => mix(seed + 977 * (k + 1)) / 2 ** 32, z = 2 * u(0) - 1, a = 2 * Math.PI * u(1), q = Math.sqrt(1 - z * z), roll = 2 * Math.PI * u(2);
  const view: V3 = [q * Math.cos(a), q * Math.sin(a), z], l = Math.hypot(view[0], view[1]) || 1, x: V3 = [-view[1] / l, view[0] / l, 0], w = cross(view, x), right = x.map((v, i) => Math.cos(roll) * v + Math.sin(roll) * w[i]!) as V3;
  return { view, up: cross(right, view) };
}
export interface PlacedShell { shell: Shell; at: V3 }
/** Its shells and where each is shown, for a galaxy whose units are `pc` parsecs: on the side of the disc from which the look goes away from it. */
export function shellStudy(id: ShellStudyId, pc: number): PlacedShell[] {
  const shells = data[id].shells as unknown as Shell[], first = shells[0]!.centre, { view } = look(id), at: V3 = [8200 / pc, 0, (view[2] < 0 ? -3000 : 3000) / pc];
  return shells.map(shell => ({ shell, at: at.map((x, i) => x + shell.centre[i]! - first[i]!) as V3 }));
}
/** The eye from which the old sheet's look has it in a picture `fovDeg` high. */
export function shellLook(id: ShellStudyId, pc: number, fovDeg: number) {
  const { view, up } = look(id), [{ shell, at }] = shellStudy(id, pc) as [PlacedShell], far = 1.3 * shell.radiusPc / pc / Math.tan(fovDeg * Math.PI / 360);
  return { ahead: view, up, eye: at.map((x, i) => x - far * view[i]!) as V3 };
}
