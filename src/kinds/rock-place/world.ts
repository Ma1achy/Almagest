/** Ground, stones, crystals and melt of the dark world of dense air, as its makers laid them (src/makers/alien/rock-world/index.ts). Imagined: only on worlds whose land says so. */
import { type Copy, filmBy, item, type Laid, laidKind, moving, shapesOf } from '../../makers/craft/laid/kind';
import { madeCell } from '../../engine/things/made-land';
import { ROUND_S, rockLamps, rockMaker, rockScene, type RockPlace } from '../../makers/alien/rock-world';

export const rockLaid = (rock: RockPlace) => shapesOf({ rock }, rockScene(rock));
/** What moves there, part by part, each with its matrices through the round. */
export const rockGoing = (rock: RockPlace): { laid: Laid; m: readonly (readonly number[])[] }[] => { const s = rockScene(rock); return s.goes.flatMap(({ copies, m }) => shapesOf({ rock }, { ...s, copies }).map(laid => ({ laid, m }))); };
export const rockPlace = laidKind('rock-place', rockMaker, {
  under: ['body'], imagined: true, sceneMs: 60000, moving: true, heat: true,
  wanted: s => s.spheres.some(x => x.land?.place?.rock) ? {} : null,
  layers: [{ cellM: 6000, reachM: 20000 }],
  *items(ctx, cell) {
    const made = ctx.body && madeCell(ctx.body, cell), rock = ctx.body?.land?.place?.rock; if (!made || !rock || !made.uv(made.there(0, 0, 0))) return;
    const at = made.own(made.there(0, 0, 0)); let n = 0, lamps = rockLamps(rockScene(rock)).map(l => ({ ...l, p: l.p.map((v, k) => v + at[k]!) as never }));
    const put = ({ shape, copies }: Laid) => item(n++, { frame: cell.frame, offset: [...made.origin] as [number, number, number], turn: made.turn }, { shape, copies: copies.map((c): Copy => { const m = [...c.m]; m[3]! += at[0]; m[7]! += at[1]; m[11]! += at[2]; return { m, tint: c.tint }; }) }, [], lamps);
    for (const laid of rockLaid(rock)) { yield put(laid); lamps = []; }
    for (const { laid, m } of rockGoing(rock)) yield moving(put(laid), filmBy(ROUND_S, m, at as never));
  },
});
