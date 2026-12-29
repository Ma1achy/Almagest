/** Houses, walls, paving and boats of the old makers of buildings (src/makers/made/works), where they put them on the land they levelled. The land, its paths, trees and plants are a living place like the others. */
import { madeCell } from '../../engine/made-land';
import { type Copy, item, laidKind, shapesOf } from '../../makers/craft/laid/kind';
import { isWork, recordOf, worksMaker } from '../../makers/made/works/index';

export const oldWorks = laidKind('old-works', worksMaker, {
  skied: true,
  under: ['body'], sceneMs: 20000,
  wanted: s => s.spheres.some(x => x.land?.place && isWork(x.land.place.maker)) ? {} : null,
  layers: [{ cellM: 6000, reachM: 20000 }],
  *items(ctx, cell) {
    const made = ctx.body && madeCell(ctx.body, cell), maker = ctx.body?.land?.place?.maker;
    // The whole scene belongs to the cell its middle lies in.
    if (!made || !maker || !isWork(maker) || !made.uv(made.there(0, 0, 0))) return;
    const ask = { view: maker }, [ex, ey] = recordOf(maker).eye;
    let n = 0;
    for (const { shape, copies } of shapesOf(ask, worksMaker.scene(ask))) {
      const put = copies.map((c): Copy => { const p = made.own(made.there(c.m[3]! - ex, c.m[7]! - ey, c.m[11]!)), m = [...c.m]; m[3] = p[0]; m[7] = p[1]; m[11] = p[2]; return { m, tint: c.tint }; });
      yield item(n++, { frame: cell.frame, offset: [...made.origin] as [number, number, number], turn: made.turn }, { shape, copies: put });
    }
  },
});
