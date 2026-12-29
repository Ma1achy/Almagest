/**
 * What stands, grows, walks and hangs in the places of the old makers of alien worlds (src/alien), as they made it and where they put it.
 * Imagined: only on worlds whose land says so.
 */
import { madeCell } from '../../engine/made-land';
import { type Copy, item, laidKind } from '../../craft/laid/kind';
import { alienLaid, alienMaker } from '../../alien/maker';
import { alienScene } from '../../alien/places';
import { drop } from '../../alien/old/wild-worlds/land.ts';

export const alienThings = laidKind('alien-things', alienMaker, {
  under: ['body'], imagined: true,
  layers: [{ cellM: 6000, reachM: 20000 }],
  *items(ctx, cell) {
    const made = ctx.body && madeCell(ctx.body, cell), view = ctx.body?.land?.place?.alien;
    // The whole scene belongs to the cell its middle lies in.
    if (!made || !view || !made.uv(made.there(0, 0, 0))) return;
    const { view: { eye } } = alienScene(view), R = ctx.body!.radiusM;
    let n = 0;
    for (const { shape, copies } of alienLaid(view)) {
      // The old far ground sank from the eye on; here the globe does it.
      const own = copies.map((c): Copy => { const x = c.m[3]!, y = c.m[7]!, p = made.own(made.there(x, y, c.m[11]! + drop(x - eye[0], y - eye[1], R))), m = [...c.m]; m[3] = p[0]; m[7] = p[1]; m[11] = p[2]; return { m, tint: c.tint }; });
      yield item(n++, { frame: cell.frame, offset: [...made.origin] as [number, number, number], turn: made.turn }, { shape, copies: own });
    }
  },
});
