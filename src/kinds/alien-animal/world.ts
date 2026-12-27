/** Imagined animals: the designs of src/makers/fauna/plans, the beasts of the first makers and the imagined ones of the casts, each a record. */
import { animalsOf } from '../../makers/alien/life/animals';
import { drop } from '../../makers/alien/wild-worlds/land.ts';
import { alienScene } from '../../makers/alien/places';
import { bodyWarmth } from '../../makers/alien/life/warm';
import { madeCell } from '../../engine/things/made-land';
import { placedCasts } from '../../makers/fauna/cast/placed';
import { after, animalAt, animalKind, sizeTurn } from '../../makers/fauna/kind';

const casts = placedCasts(true);
export const alienAnimal = animalKind('alien-animal', {
  imagined: true, wanted: s => s.spheres.some(x => x.land?.place?.alien) ? {} : casts.wanted!(s),
  // Those of the old pictures' places (src/makers/alien), where their makers put them.
  place: { layers: [{ cellM: 1500, reachM: 4000 }], *items(ctx, cell) {
    const made = ctx.body && madeCell(ctx.body, cell), view = ctx.body?.land?.place?.alien; if (made && !view) yield* casts.place.items(ctx, cell); if (!made || !view) return;
    const { scene, view: { eye } } = alienScene(view); let n = 0;
    for (const { being, m } of animalsOf(scene)) {
      const x = m[3]!, y = m[7]!, k = n++, p = made.there(x, y, m[11]! + drop(x - eye[0], y - eye[1], ctx.body!.radiusM)); if (!made.uv(p)) continue;
      const { size, turn } = sizeTurn(m); yield animalAt(k, { frame: cell.frame, offset: [...p] as [number, number, number], turn: after(made.turn, turn) }, being, { size, seenM: 4000, kelvin: bodyWarmth(scene.people) });
    }
  } },
});
