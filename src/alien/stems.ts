/** The trees that an old alien place asked for, in a box of its land, as the living places hand theirs over (flora/sites/places.ts `trees`). */
import type { Grown } from '../flora/sites/places';
import { ownSpot } from '../flora/sites/places';
import type { V3 } from '../flora/kit';
import { grownFor } from '../flora/sites/wood';
import { drop } from './old/wild-worlds/land.ts';
import { type AlienView, alienScene } from './places';

/** `up`: which way a tree stands whose land floats and leans, on the axes of the place. */
export function* alienTrees(view: AlienView, radiusM: number, x0: number, y0: number, x1: number, y1: number): Iterable<Grown & { up?: V3 }> {
  const { scene, view: { eye } } = alienScene(view), flat = view.id in FLAT;
  for (const { stems, look, browse, base: b } of scene.trees) for (const s of stems) {
    const x = b ? b[0]! * s.x + b[1]! * s.y + b[2]! * s.z + b[3]! : s.x, y = b ? b[4]! * s.x + b[5]! * s.y + b[6]! * s.z + b[7]! : s.y;
    if (x < x0 || x >= x1 || y < y0 || y >= y1) continue;
    const z = b ? b[8]! * s.x + b[9]! * s.y + b[10]! * s.z + b[11]! : s.z, g = grownFor(s, browse, ownSpot(s, Math.hypot(x - eye[0], y - eye[1], b ? z - eye[2] : 0)));
    yield { x, y, z: z - 0.05 + (flat ? 0 : drop(x - eye[0], y - eye[1], radiusM)), stem: s, look: look && { autumn: look.autumn ?? 0, bare: look.bare ?? 0 }, ...g, ...b && { turn: g.turn + Math.atan2(b[4]!, b[0]!), up: [b[2]!, b[6]!, b[10]!] as unknown as V3 } };
  }
}
/** The lands of alien-lands are flat: nothing of theirs sank with the globe. */
export const FLAT: Partial<Record<AlienView['id'], true>> = { sel: true, vesper: true, lyre: true, rove: true, pane: true, keel: true, umbra: true, floor: true, fungus: true, patch: true, belt: true };
