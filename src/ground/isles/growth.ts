/** What stands on a floating piece: its wood by the one maker of woods (flora/sites/wood.ts), each foot on the rock as it is, by alien-lands/isle.ts `settle`. */
import { HOLM_TREES } from '../../flora/trees/invent';
import { wood, type Stem } from '../../flora/sites/wood';
import type { V3 } from '../../flora/kit';
import { body, frameOf, site, type Isle, type World } from './isles';

/** `at`: its foot on the axes of the land under the pieces, m. Trees stand upright there, not square to a tilted piece. */
export interface Rooted { at: V3; stem: Stem }
/** The giant is of the great forest below, not of the pieces. */
const KINDS = Object.keys(HOLM_TREES).filter(k => k !== 'holm-giant');
const made = new Map<string, readonly Rooted[]>();
/** Every tree of a piece. */
export function treesOn(w: World, i: Isle): readonly Rooted[] {
  const key = JSON.stringify([w, i]), had = made.get(key);
  if (had) return had;
  const B = body(i), G = site(w, i, B), to = frameOf(i).to, e = 1.4 * i.R, out: Rooted[] = [];
  for (const s of wood(G, -e, -e, e, e, { trees: KINDS })) {
    if (G.edge(s.x, s.y) > 0.985) continue;
    const z = G.real(s.x, s.y);
    // Where blocks have fallen out of the edge there is nothing to stand on.
    if (z < s.z - 3) continue;
    s.z = z;
    out.push({ at: to([s.x, s.y, z - 0.05]), stem: s });
  }
  if (made.size > 40) made.clear();
  made.set(key, out);
  return out;
}
