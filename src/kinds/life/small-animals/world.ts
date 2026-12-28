import { item, laidKind } from '../../../engine/simulate/things/laid-kind';
import { type Laid, shapesOf } from '../../../makers/built/craft/laid/shapes';
import { madeCell } from '../../../engine/run/things/made-land';
import { type SmallAsk, smallMaker, smallScene } from '../../../makers/life/fauna/small/index';
import { isSmall, pictureOf } from '../../../makers/life/fauna/small/pictures';

const shapes = new Map<string, readonly Laid[]>();
export const smallLaid = (a: SmallAsk): readonly Laid[] => { const k = JSON.stringify(a); let l = shapes.get(k); if (!l) shapes.set(k, l = shapesOf(a, smallScene(a))); return l; };
const life = laidKind('small-life', smallMaker, {
  under: ['body'], sceneMs: 30000, soft: true,
  layers: [{ cellM: 128, reachM: 400 }],
  *items(ctx, cell) {
    const made = ctx.body && madeCell(ctx.body, cell), id = made?.maker;
    if (!made || !id || !isSmall(id) || !made.uv(made.there(0, 0, 0))) return;
    const o = made.own(made.there(0, 0, 0)); let n = 0;
    for (const { shape, copies } of smallLaid({ picture: pictureOf(id) })) yield item(n++, { frame: cell.frame, offset: [...made.origin], turn: made.turn }, { shape, copies: copies.map(c => { const m = [...c.m]; m[3]! += o[0]; m[7]! += o[1]; m[11]! += o[2]; return { m, tint: c.tint }; }) });
  },
});
export const smallLife = { ...life, wanted: (s: Parameters<NonNullable<typeof life.wanted>>[0]) => s.spheres.some(x => x.land?.place && isSmall(x.land.place.maker)) ? {} : null };
