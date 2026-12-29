/** Ground, stones, crystals and melt of the dark world of dense air, as its makers laid them (src/alien/rock-world.ts). Imagined: only on worlds whose land says so. */
import { type Copy, item, laidKind, shapesOf } from '../../craft/laid/kind';
import { madeCell } from '../../engine/made-land';
import { rockLamps, rockMaker, rockScene, type RockPlace } from '../../alien/rock-world';

export const rockLaid = (rock: RockPlace) => shapesOf({ rock }, rockScene(rock));
export const rockPlace = laidKind('rock-place', rockMaker, {
  under: ['body'], imagined: true, sceneMs: 60000,
  wanted: s => s.spheres.some(x => x.land?.place?.rock) ? {} : null,
  layers: [{ cellM: 6000, reachM: 20000 }],
  *items(ctx, cell) {
    const made = ctx.body && madeCell(ctx.body, cell), rock = ctx.body?.land?.place?.rock; if (!made || !rock || !made.uv(made.there(0, 0, 0))) return;
    const at = made.own(made.there(0, 0, 0)); let n = 0, lamps = rockLamps(rockScene(rock)).map(l => ({ ...l, p: l.p.map((v, k) => v + at[k]!) as never }));
    for (const { shape, copies } of rockLaid(rock)) { yield item(n++, { frame: cell.frame, offset: [...made.origin] as [number, number, number], turn: made.turn }, { shape, copies: copies.map((c): Copy => { const m = [...c.m]; m[3]! += at[0]; m[7]! += at[1]; m[11]! += at[2]; return { m, tint: c.tint }; }) }, [], lamps); lamps = []; }
  },
});
