import type { Vector3 } from '../../../life/flora/kit';
import { strandsOf } from './growth';
import type { Isle } from './index';

const PART_M = 90, SEEN_LENGTHS = 60;
export interface Hung { plant: string; mid: Vector3; seenM: number; all: { at: Vector3; turn: [number, number, number, number]; size: number; form: number; own: number }[] }
export function hanging(i: Isle): Hung[] {
  const by = new Map<string, Hung>();
  for (const s of strandsOf(i)) {
    const cell = [0, 1].map(k => Math.floor(s.at[k]! / PART_M)), key = `${s.plant},${cell}`;
    let b = by.get(key);
    if (!b) by.set(key, b = { plant: s.plant, mid: [(cell[0]! + 0.5) * PART_M, (cell[1]! + 0.5) * PART_M, i.c[2]], seenM: SEEN_LENGTHS * Number(s.plant.split('-')[1]), all: [] });
    const { mid } = b;
    b.all.push({ at: s.at.map((x, k) => x - mid[k]!) as Vector3, turn: [0, 0, Math.sin(s.turn / 2), Math.cos(s.turn / 2)], size: s.size, form: s.form, own: s.own });
  }
  return [...by.values()];
}
