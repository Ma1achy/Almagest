/** Small plants as a colour of the ground: what one of each kind shows from above, from its own leaves and petals (engine/matter/paints.json), for where they stand too far off to be drawn one by one. */
import paints from '../../engine/matter/paints.json';
import { PLANT, type PlantId } from '../../kinds/herb/plants';
import type { V3 } from '../kit';

/** `sent`: light sent back by a close growth of it, at the three colours of the makers; `leafM2`: leaf of one plant, one side. */
export interface Mean { sent: V3; leafM2: number }
const paint = new Map((paints.substances as { id: string; refl: number[]; tran?: number[] }[]).map(s => [s.id, s])), known = new Map<string, Mean>();
/** Leaves shade one another: a stand sends back so much of what one leaf does (living-ground/scenes.ts has 0.52 to 0.72 for its grass and crowns). */
const SHADED = 0.6;
export function meanOf(id: string): Mean {
  let m = known.get(id);
  if (!m) {
    const p = PLANT[id as PlantId], sum = [0, 0, 0]; let all = 0, leaf = 0;
    // What stands highest is seen first.
    for (const s of p.slots) { const c = paint.get(s.of); leaf += s.area; if (!c) continue; const w = s.area * (0.35 + 0.65 * Math.min(1, Math.max(0, s.high / Math.max(p.high, 0.01)))); all += w; c.refl.forEach((r, i) => { sum[i]! += w * (r + 0.35 * (c.tran?.[i] ?? 0)); }); }
    known.set(id, m = { sent: sum.map(x => all ? SHADED * x / all : 0.05) as V3, leafM2: leaf });
  }
  return m;
}
