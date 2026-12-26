/** The strands of a piece in patches for the small-plant kind: one sort of one length in one part of the rim, so that each part has its detail by its own distance. */
import type { V3 } from '../../makers/flora/kit';
import { strandsOf } from '../../makers/ground/isles/growth';
import type { Isle } from '../../makers/ground/isles/isles';

/** Width of a part, m; how far a strand is drawn, in its own lengths. */
const PART = 90, SEEN = 60;
export interface Hung { plant: string; mid: V3; seenM: number; all: { at: V3; turn: [number, number, number, number]; size: number; form: number; own: number }[] }
export function hanging(i: Isle): Hung[] {
  const by = new Map<string, Hung>();
  for (const s of strandsOf(i)) {
    const cell = [0, 1].map(k => Math.floor(s.at[k]! / PART)), key = `${s.plant},${cell}`;
    let b = by.get(key);
    if (!b) by.set(key, b = { plant: s.plant, mid: [(cell[0]! + 0.5) * PART, (cell[1]! + 0.5) * PART, i.c[2]], seenM: SEEN * Number(s.plant.split('-')[1]), all: [] });
    const { mid } = b;
    b.all.push({ at: s.at.map((x, k) => x - mid[k]!) as V3, turn: [0, 0, Math.sin(s.turn / 2), Math.cos(s.turn / 2)], size: s.size, form: s.form, own: s.own });
  }
  return [...by.values()];
}
