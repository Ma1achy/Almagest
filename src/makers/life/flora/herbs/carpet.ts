import paints from '../../../../core/physics/light/colour/paints.json';
import { PLANT, type PlantId } from './records';
import type { Vector3 } from '../kit';

export interface Mean { sent: Vector3; leafM2: number }
const paint = new Map((paints.substances as { id: string; refl: number[]; tran?: number[] }[]).map(s => [s.id, s])), known = new Map<string, Mean>();
// source: living-ground/scenes.ts (0.52–0.72)
const SHADED = 0.6;
export function meanOf(id: string): Mean {
  let m = known.get(id);
  if (!m) {
    const p = PLANT[id as PlantId], sum = [0, 0, 0]; let all = 0, leaf = 0;
    for (const s of p.slots) { const c = paint.get(s.of); leaf += s.area; if (!c) continue; const w = s.area * (0.35 + 0.65 * Math.min(1, Math.max(0, s.high / Math.max(p.high, 0.01)))); all += w; c.refl.forEach((r, i) => { sum[i]! += w * (r + 0.35 * (c.tran?.[i] ?? 0)); }); }
    known.set(id, m = { sent: sum.map(x => all ? SHADED * x / all : 0.05) as Vector3, leafM2: leaf });
  }
  return m;
}
