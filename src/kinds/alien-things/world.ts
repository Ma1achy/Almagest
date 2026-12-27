/**
 * What stands, grows, walks and hangs in the places of the old makers of alien worlds (src/makers/alien), as they made it and where they put it.
 * Imagined: only on worlds whose land says so.
 */
import type { Mist } from '../../core/matter/mist';
import { madeCell } from '../../engine/things/made-land';
import { type Copy, item, laidKind } from '../../makers/craft/laid/kind';
import { alienLaid, alienMaker, decksOf, hazeOf, lampsIn, lifeMist, mistOf } from '../../makers/alien/maker';
import { alienScene } from '../../makers/alien/places';
import { isFlat } from '../../makers/alien/life/stems';
import type { V3 } from '../../makers/craft/laid/scene';
import { drop } from '../../makers/alien/wild-worlds/land.ts';

export const alienThings = laidKind('alien-things', alienMaker, {
  under: ['body'], imagined: true, sceneMs: 15000,
  wanted: s => s.spheres.some(x => x.land?.place?.alien) ? {} : null,
  layers: [{ cellM: 6000, reachM: 20000 }],
  *items(ctx, cell) {
    const made = ctx.body && madeCell(ctx.body, cell), view = ctx.body?.land?.place?.alien;
    // The whole scene belongs to the cell its middle lies in.
    if (!made || !view || !made.uv(made.there(0, 0, 0))) return;
    const there = alienScene(view), { scene, view: old } = there, { eye } = old, R = ctx.body!.radiusM;
    const lower = (x: number, y: number) => isFlat(view.id) ? 0 : drop(x - eye[0], y - eye[1], R);
    const own = (x: number, y: number, z: number) => made.own(made.there(x, y, z + lower(x, y))) as unknown as V3;
    let n = 0, lamps = lampsIn(there).map(l => ({ ...l, p: own(...l.p) })), mists = [...scene.fog.map(mistOf), ...hazeOf(old), ...decksOf(old, there.radiusM), ...lifeMist(view)].map((m): Mist => ({ ...m, at: own(...m.at) }));
    for (const { shape, copies } of alienLaid(view)) {
      // The old far ground sank from the eye on; here the globe does it.
      const put = copies.map((c): Copy => { const p = own(c.m[3]!, c.m[7]!, c.m[11]!), m = [...c.m]; m[3] = p[0]; m[7] = p[1]; m[11] = p[2]; return { m, tint: c.tint }; });
      yield item(n++, { frame: cell.frame, offset: [...made.origin] as [number, number, number], turn: made.turn }, { shape, copies: put }, mists, lamps); mists = []; lamps = [];
    }
  },
});
