import { madeCell } from '../../../engine/run/things/made-land';
import { item, laidKind } from '../../../engine/simulate/things/laid-kind';
import { type Copy, type Laid, shapesOf } from '../../../makers/built/craft/laid/shapes';
import type { LaidMaker, LaidScene } from '../../../makers/built/craft/laid/scene';
import { laidScene } from '../../../makers/life/alien/maker';
import { type LivingId, livingPlace } from '../../../makers/life/flora/sites/all';
import { isLiving } from '../../../makers/land/local-ground/makers';

interface Ask { place: LivingId }
const scenes = new Map<LivingId, LaidScene>(), shapes = new Map<LivingId, readonly Laid[]>();
const sceneOf = (id: LivingId): LaidScene => { let s = scenes.get(id); if (!s) scenes.set(id, s = laidScene(livingPlace(id).between!())); return s; };
export const laidBetween = (id: LivingId): readonly Laid[] => { let l = shapes.get(id); if (!l) shapes.set(id, l = shapesOf({ place: id } satisfies Ask, sceneOf(id))); return l; };
const maker: LaidMaker<Ask> = { version: 'between-1', scene: ({ place }) => sceneOf(place) };

const things = laidKind('place-things', maker, {
  under: ['body'],
  layers: [{ cellM: 256, reachM: 800 }],
  sceneMs: 6000,
  *items(ctx, cell) {
    const made = ctx.body && madeCell(ctx.body, cell), id = made?.maker;
    if (!made || !id || !isLiving(id) || !made.uv(made.there(0, 0, 0)) || !livingPlace(id).between) return;
    const [ex, ey] = livingPlace(id).foot!; let n = 0;
    for (const { shape, copies } of laidBetween(id)) {
      const own = copies.map((c): Copy => { const m = [...c.m], p = made.own(made.there(m[3]! - ex, m[7]! - ey, m[11]!)); m[3] = p[0]; m[7] = p[1]; m[11] = p[2]; return { m, tint: c.tint }; });
      yield item(n++, { frame: cell.frame, offset: [...made.origin], turn: made.turn }, { shape, copies: own });
    }
  },
});
export const placeThings = { ...things, wanted: (s: Parameters<NonNullable<typeof things.wanted>>[0]) => s.spheres.some(x => x.land?.place && isLiving(x.land.place.maker)) ? {} : null };
