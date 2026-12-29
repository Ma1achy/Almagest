/** The animals of the alien seas (src/alien-seas), swimming by their maker's rules: shoals on their rounds, those who hunt them, jellies, the layer that climbs. What stands, floats and glows there is `sea-life`. */
import type { LaidMaker } from '../../craft/laid/scene';
import { laidKind, type Thing } from '../../craft/laid/kind';
import { isAllSea, type SeaPlace, seaSeen } from '../../alien-seas/places';
import { seaMaker } from '../../alien-seas/seas';
import { type Goes, jointsOf, lampsAt, strokeScene, type SwimAsk, type Swimmers, swimmersOf } from '../../alien-seas/swimmers';
import type { Item, Quat } from '../../engine/kind';
import { madeCell } from '../../engine/made-land';
import type { Copy } from '../../craft/laid/kind';

const maker: LaidMaker<SwimAsk> = { version: `swims ${seaMaker.version}`, scene: strokeScene }, goesOf = (t: Thing) => t.goes as Goes;
/** `by`: where the maker's zero lies in the place. */
export function swimItem(n: number, place: { frame: string; offset: [number, number, number]; turn: Quat }, { laid, goes, beatS, at, reachM }: Swimmers, by: readonly number[]): Item<Thing, Copy> {
  const mid = at.map((v, k) => v + by[k]!) as [number, number, number], grow = Math.max(...laid.copies.map(c => Math.hypot(c.m[0]!, c.m[4]!, c.m[8]!)));
  return { n, place, data: { ...laid.shape, spanM: Math.hypot(...mid) + reachM, grow, beatS, goes: { ...goes, by: [by[0]!, by[1]!, by[2]!] } satisfies Goes }, pieces: laid.copies, groups: [{ count: laid.copies.length, at: mid, reachM }] };
}
export const seaSwimmers = laidKind('sea-swims', maker, {
  under: ['body'], with: 'sea-life', imagined: true, sceneMs: 60000, soft: true, beats: true,
  joints: { count: (t: Thing) => goesOf(t).who.length, at: (t: Thing, m, out) => { out.set(jointsOf(goesOf(t), m)); } }, lampsNow: (t, m) => lampsAt(goesOf(t), m),
  wanted: s => s.spheres.some(x => x.land?.place?.sea && !isAllSea(x.land.place.sea)) ? {} : null,
  layers: [{ cellM: 6000, reachM: 20000 }],
  *items(ctx, cell) {
    const made = ctx.body && madeCell(ctx.body, cell), sea = ctx.body?.land?.place?.sea; if (!made || !sea || isAllSea(sea) || !made.uv(made.there(0, 0, 0))) return;
    const at = made.own(made.there(0, 0, -seaSeen(sea).under)), place = { frame: cell.frame, offset: [...made.origin] as [number, number, number], turn: made.turn }; let n = 0;
    for (const s of swimmersOf(sea as SeaPlace)) yield swimItem(n++, place, s, at);
  },
});
