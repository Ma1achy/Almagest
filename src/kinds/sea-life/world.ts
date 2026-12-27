/**
 * What lives in the seas of other worlds: swimmers, shoals, jellies, stalks, reef builders, rafts, the small lights of the deep (src/makers/alien-seas), and the porters and animals of a world that is all sea; with it the rock, ledges,
 * springs and ice of each place. Imagined: only on worlds whose land says so.
 */
import type { LaidMaker } from '../../makers/craft/laid/scene';
import { type Copy, type Laid, item, laidKind, shapesOf } from '../../makers/craft/laid/kind';
import { madeCell } from '../../engine/things/made-land';
import { allSeaMaker, allSeaScene, type AllSeaView } from '../../makers/alien-seas/all-sea';
import { type AllSeaPlace, isAllSea, seaSeen } from '../../makers/alien-seas/places';
import { rockScene } from '../../makers/alien-seas/rock';
import { eyeLamps, seaLamps, seaMaker, seaScene, type SeaPlace } from '../../makers/alien-seas/core';

type Ask = { sea: SeaPlace } | { rock: SeaPlace } | { allSea: AllSeaView };
const maker: LaidMaker<Ask> = { version: `${seaMaker.version} ${allSeaMaker.version}`, scene: a => 'sea' in a ? seaMaker.scene(a) : 'rock' in a ? rockScene(a.rock) : allSeaMaker.scene(a) };
export const allSeaLaid = (allSea: AllSeaView) => shapesOf({ allSea }, allSeaScene(allSea));
export const seaLaid = (sea: SeaPlace) => shapesOf({ sea }, seaScene(sea));
export const rockLaid = (rock: SeaPlace) => shapesOf({ rock }, rockScene(rock));
/** The same copies `by` farther on. */
const moved = ({ shape, copies }: Laid, by: readonly number[]): Laid => ({ shape, copies: copies.map((c): Copy => { const m = [...c.m]; m[3]! += by[0]!; m[7]! += by[1]!; m[11]! += by[2]!; return { m, tint: c.tint }; }) });
export const seaLife = laidKind('sea-life', maker, {
  under: ['body'], imagined: true, sceneMs: 60000, soft: (a: Ask) => !('rock' in a),
  wanted: s => s.spheres.some(x => x.land?.place?.sea) ? {} : null,
  layers: [{ cellM: 6000, reachM: 20000 }],
  *items(ctx, cell) {
    const made = ctx.body && madeCell(ctx.body, cell), sea = ctx.body?.land?.place?.sea; if (!made || !sea || !made.uv(made.there(0, 0, 0))) return;
    // The makers' axes have their zero under so much water; the lamps of the eye are told from the mean sea.
    const top = made.own(made.there(0, 0, 0)), at = made.own(made.there(0, 0, -seaSeen(sea).under)), place = { frame: cell.frame, offset: [...made.origin] as [number, number, number], turn: made.turn }, by = (p: readonly number[], o: readonly number[]) => p.map((v, k) => v + o[k]!) as never;
    const all = isAllSea(sea) ? sea.slice(8) as AllSeaPlace : null, { life } = all ? allSeaScene(all) : seaScene(sea as SeaPlace), laid = all ? allSeaLaid(all) : [...seaLaid(sea as SeaPlace), ...rockLaid(sea as SeaPlace)];
    let n = 0, lamps = [...seaLamps(life).map(l => ({ ...l, p: by(l.p, at) })), ...eyeLamps(sea).map(l => ({ ...l, p: by(l.p, top) }))];
    for (const l of laid) { yield item(n++, place, moved(l, at), [], lamps); lamps = []; }
  },
});
