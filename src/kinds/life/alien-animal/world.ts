import { placedAnimal } from '../../../engine/simulate/life/fauna/placement';
import { animalsOf } from '../../../makers/life/alien/species/animals';
import { drop } from '../../../makers/life/alien/habitats/land.ts';
import { placedScene } from '../../../makers/life/alien/sites/placement';
import { bodyWarmth } from '../../../makers/life/alien/species/warm';
import { madeCell, recordedCell } from '../../../engine/run/things/ground/made';
import { placedCasts } from '../../../engine/simulate/life/fauna/cast-placed';
import { after, animalKind, sizeTurn } from '../../../engine/simulate/life/fauna/kind';

const casts = placedCasts(true);
export const alienAnimal = animalKind('alien-animal', {
  imagined: true, wanted: s => s.spheres.some(x => x.land?.place?.alien) ? {} : casts.wanted!(s),
  place: { layers: [{ ...casts.place.layers[0]!, early: (body, cell) => body.land?.place?.alien
    ? !!recordedCell(body, cell) : !!casts.place.layers[0]!.early?.(body, cell) }], *items(ctx, cell) {
    const made = ctx.body && madeCell(ctx.body, cell), view = ctx.body?.land?.place?.alien; if (made && !view) yield* casts.place.items(ctx, cell); if (!made || !view) return;
    const there = placedScene(view);
    if (!there) return;
    const { scene, view: { eye } } = there; let n = 0;
    for (const { being, m } of animalsOf(scene)) {
      const x = m[3]!, y = m[7]!, k = n++, p = made.there(x, y, m[11]! + drop(x - eye[0], y - eye[1], ctx.body!.radiusM)); if (!made.uv(p)) continue;
      const { size, turn } = sizeTurn(m); yield* placedAnimal(k, { frame: cell.frame, offset: [...p] as [number, number, number], turn: after(made.turn, turn) }, being, { size, seenM: 4000, kelvin: bodyWarmth(scene.people) });
    }
  } },
});
