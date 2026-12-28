import { item, laidKind } from '../../../engine/simulate/things/laid-kind';
import { type Copy, shapesOf } from '../../../makers/built/craft/laid/shapes';
import { madeCell } from '../../../engine/run/things/made-land';
import { isleLamps, isleMaker, isleScene, type IsleView } from '../../../makers/life/alien-seas/isles';

export const isleLaid = (isle: IsleView) => shapesOf({ isle }, isleScene(isle));
export const seaIsle = laidKind('sea-isle', isleMaker, {
  under: ['body'], imagined: true, sceneMs: 120000,
  wanted: s => s.spheres.some(x => x.land?.place?.isle) ? {} : null,
  layers: [{ cellM: 6000, reachM: 20000 }],
  *items(ctx, cell) {
    const made = ctx.body && madeCell(ctx.body, cell), isle = ctx.body?.land?.place?.isle; if (!made || !isle || !made.uv(made.there(0, 0, 0))) return;
    const at = made.own(made.there(0, 0, 0)); let n = 0, lamps = isleLamps(isleScene(isle).life).map(l => ({ ...l, p: l.p.map((v, k) => v + at[k]!) as never }));
    for (const { shape, copies } of isleLaid(isle)) { yield item(n++, { frame: cell.frame, offset: [...made.origin] as [number, number, number], turn: made.turn }, { shape, copies: copies.map((c): Copy => { const m = [...c.m]; m[3]! += at[0]; m[7]! += at[1]; m[11]! += at[2]; return { m, tint: c.tint }; }) }, [], lamps); lamps = []; }
  },
});
