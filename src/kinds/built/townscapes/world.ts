import { madeCell } from '../../../engine/run/things/made-land';
import { item, laidKind } from '../../../engine/simulate/things/laid-kind';
import { type Copy, shapesOf } from '../../../makers/built/craft/laid/shapes';
import { isWork, recordOf, worksMaker } from '../../../makers/built/made/townscapes/index';

export const works = laidKind('works', worksMaker, {
  skied: true,
  under: ['body'], sceneMs: 20000,
  wanted: s => s.spheres.some(x => x.land?.place && isWork(x.land.place.maker)) ? {} : null,
  layers: [{ cellM: 6000, reachM: 20000 }],
  *items(ctx, cell) {
    const made = ctx.body && madeCell(ctx.body, cell), maker = ctx.body?.land?.place?.maker;
    if (!made || !maker || !isWork(maker) || !made.uv(made.there(0, 0, 0))) return;
    const ask = { view: maker }, [ex, ey] = recordOf(maker).eye;
    let n = 0;
    for (const { shape, copies } of shapesOf(ask, worksMaker.scene(ask))) {
      const put = copies.map((c): Copy => { const p = made.own(made.there(c.m[3]! - ex, c.m[7]! - ey, c.m[11]!)), m = [...c.m]; m[3] = p[0]; m[7] = p[1]; m[11] = p[2]; return { m, tint: c.tint }; });
      yield item(n++, { frame: cell.frame, offset: [...made.origin] as [number, number, number], turn: made.turn }, { shape, copies: put });
    }
  },
});
