/** A living reef with its bed, corals, weed, grass and fish, as its maker laid it (src/reef). Only where the land says so. */
import { type Copy, type Thing, filmBy, item, laidKind, moving } from '../../craft/laid/kind';
import type { Item } from '../../engine/kind';
import type { Lamp } from '../../engine/surface/lamps';
import type { Mist } from '../../engine/surface/mist';
import { madeCell } from '../../engine/made-land';
import type { ReefAsk, ReefThings } from '../../reef/reef';
import { reefCode } from '../../reef/here';

/** Copies of a shape as an item, beating and going its way; `by`: where the reef's axes lie on the item's. */
export function reefItem(n: number, place: Parameters<typeof item>[1], { laid, beatS, way }: ReefThings, by: readonly [number, number, number] = [0, 0, 0], lamps: readonly Lamp[] = [], mists: readonly Mist[] = []): Item<Thing, Copy> {
  const i = item(n, place, { shape: laid.shape, copies: laid.copies.map((c): Copy => { const m = [...c.m]; m[3]! += by[0]; m[7]! += by[1]; m[11]! += by[2]; return { ...c, m }; }) }, mists.map(q => ({ ...q, at: q.at.map((v, k) => v + by[k]!) as never })), lamps.map(l => ({ ...l, p: l.p.map((v, k) => v + by[k]!) as never }))), t = beatS ? { ...i, data: { ...i.data, beatS } } : i;
  return way ? moving(t, filmBy(way.secs, way.m, by)) : t;
}
export const livingReef = laidKind('living-reef', { version: 'reef-1', scene: (a: ReefAsk) => reefCode().reefScene(a) }, {
  under: ['body'], sceneMs: 15000, moving: true, beats: true,
  wanted: s => s.spheres.some(x => x.land?.place?.reef) ? {} : null,
  layers: [{ cellM: 6000, reachM: 20000 }],
  *items(ctx, cell) {
    const made = ctx.body && madeCell(ctx.body, cell), reef = ctx.body?.land?.place?.reef; if (!made || !reef || !made.uv(made.there(0, 0, 0))) return;
    const at = made.own(made.there(0, 0, 0)); let n = 0, lamps = reefCode().reefLamps(reef), mists = reefCode().reefMists(reef);
    for (const q of reefCode().reefLaid(reef)) { yield reefItem(n++, { frame: cell.frame, offset: [...made.origin] as [number, number, number], turn: made.turn }, q, at as unknown as [number, number, number], lamps, mists); lamps = []; mists = []; }
  },
});
