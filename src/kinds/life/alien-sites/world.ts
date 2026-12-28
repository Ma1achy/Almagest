import type { Mist } from '../../../core/physics/matter/mist';
import { madeCell } from '../../../engine/run/things/made-land';
import { item, laidKind } from '../../../engine/simulate/things/laid-kind';
import type { Copy } from '../../../makers/built/craft/laid/shapes';
import { alienLaid, alienMaker, decksOf, hazeOf, lampsIn, lifeMist, mistOf } from '../../../makers/life/alien/maker';
import { placedScene } from '../../../makers/life/alien/site-catalogue/placement';
import { isFlat } from '../../../makers/life/alien/species/stems';
import type { Vector3 } from '../../../makers/built/craft/laid/scene';
import { drop } from '../../../makers/life/alien/planetary-habitats/land.ts';

export const alienThings = laidKind('alien-things', alienMaker, {
  under: ['body'], imagined: true, sceneMs: 15000,
  wanted: s => s.spheres.some(x => x.land?.place?.alien) ? {} : null,
  layers: [{ cellM: 6000, reachM: 20000 }],
  *items(ctx, cell) {
    const made = ctx.body && madeCell(ctx.body, cell), view = ctx.body?.land?.place?.alien;
    if (!made || !view || !made.uv(made.there(0, 0, 0))) return;
    const there = placedScene(view);
    if (!there) return;
    const { scene, view: old } = there, { eye } = old, R = ctx.body!.radiusM;
    const lower = (x: number, y: number) => isFlat(view.id) ? 0 : drop(x - eye[0], y - eye[1], R);
    const own = (x: number, y: number, z: number): Vector3 => {
      const p = made.own(made.there(x, y, z + lower(x, y)));
      return [p[0], p[1], p[2]];
    };
    let n = 0, lamps = lampsIn(there).map(l => ({ ...l, p: own(...l.p) })), mists = [...scene.fog.map(mistOf), ...hazeOf(old), ...decksOf(old, there.radiusM), ...lifeMist(view)].map((m): Mist => ({ ...m, at: own(...m.at) }));
    for (const { shape, copies } of alienLaid(view)) {
      const put = copies.map((c): Copy => { const p = own(c.m[3]!, c.m[7]!, c.m[11]!), m = [...c.m]; m[3] = p[0]; m[7] = p[1]; m[11] = p[2]; return { m, tint: c.tint }; });
      yield item(n++, { frame: cell.frame, offset: [...made.origin] as [number, number, number], turn: made.turn }, { shape, copies: put }, mists, lamps); mists = []; lamps = [];
    }
  },
});
