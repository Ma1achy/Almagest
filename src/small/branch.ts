/**
 * The tree the leaf belongs to: an oak of src/kinds/tree, stood so that the leaf hangs at the rim of its crown, among the shoots, with the way to the sun and to the eye clear.
 * Growing it takes some 0.3 s: `branch` runs in a worker, `stood` puts it on its ground.
 */
import type { Cell, Item } from '../engine/kind';
import { inFrame, standing } from '../engine/stand';
import { formOf } from '../kinds/tree/form';
import { treeAt, type Part, type Tree } from '../kinds/tree/index';

type V3 = [number, number, number];
const FORM = { species: 'oak', stand: 0, g: 10 };
/** `tip`: the place on the tree's axes, m, where the leaf hangs; `way`: level, from there to the eye. */
export interface Branch { tip: V3; way: V3; clearM: number; item: Item<Tree, Part> }
/** Height of the leaf over the land, m, and the crown's outermost shoots about there. */
export function branch({ highM }: { highM: number }): Branch {
  const { bunches } = formOf(FORM); let best: { tip: V3; way: V3; clearM: number; far: number } | null = null;
  for (const b of bunches) {
    if (Math.abs(b.at[2] - highM) > 0.5) continue;
    const far = Math.hypot(b.at[0], b.at[1]), out = [b.at[0] / far, b.at[1] / far] as const, tip: V3 = [b.at[0] + out[0] * b.reachM, b.at[1] + out[1] * b.reachM, b.at[2]];
    for (const side of [-1, 1]) {
      // Past the crown, not through it: what is behind the leaf is open sky.
      const way: V3 = [-out[1] * side, out[0] * side, 0]; let clearM = Infinity;
      for (const o of bunches) for (const [from, to] of [[0, 1.5], [-12, 0]] as const) { const v = o.at.map((x, i) => x - tip[i]!), t = Math.min(to, Math.max(from, v[0]! * way[0] + v[1]! * way[1])); clearM = Math.min(clearM, Math.hypot(v[0]! - t * way[0], v[1]! - t * way[1], v[2]!) - o.reachM); }
      if (!best || clearM > best.clearM) best = { tip, way, clearM, far };
    }
  }
  if (!best) throw new Error(`The oak has no shoots ${highM} m up`);
  const { tip, way, clearM } = best;
  return { tip, way, clearM, item: treeAt(0, { frame: '', offset: [0, 0, 0], turn: [0, 0, 0, 1] }, FORM, 1, 0.4) };
}
export const branchCell = (ground: string): Cell => ({ frame: ground, level: 0, at: [0, 0, 0], layer: 7 });
/** The tree in its ground's frame, m: the leaf at `leaf`, looked at from `front`, `up` away from the ground. */
export function stood(b: Branch, ground: string, leaf: V3, front: V3, up: V3): Item<Tree, Part> {
  const dot = (p: readonly number[], q: readonly number[]) => p[0]! * q[0]! + p[1]! * q[1]! + p[2]! * q[2]!, on = (h: number) => dot(inFrame(standing(up, h), b.way), front), heading = Math.atan2(on(Math.PI / 2), on(0)), turn = standing(up, heading), tip = inFrame(turn, b.tip);
  return { ...b.item, place: { frame: ground, offset: [leaf[0] - tip[0], leaf[1] - tip[1], leaf[2] - tip[2]], turn } };
}
