import { type ReefPlace, reefPlaceScene } from '../../../makers/life/reef/places';
import { reefForm, type ReefForm } from '../../../makers/life/reef/standing';
import type { LaidMaker } from '../../../makers/shared/laid/scene';
import { item, laidKind } from '../../../engine/simulate/things/laid-kind';
import { type Copy, type Laid, shapesOf } from '../../../makers/shared/laid/shapes';
import { madeCell } from '../../../engine/run/things/ground/made';
import { allSeaMaker, allSeaScene, type AllSeaView } from '../../../makers/life/alien-seas/all-sea';
import { type AllSeaPlace, type SeaView, isAllSea, isReef, seaSeen } from '../../../makers/life/alien-seas/places';
import { rockScene } from '../../../makers/life/alien-seas/rock';
import { eyeLamps, seaLamps, seaMaker, seaScene, type SeaLife, type SeaPlace } from '../../../makers/life/alien-seas/core';

type Ask = { reef: ReefForm } | { garden: ReefPlace } | { sea: SeaPlace } | { rock: SeaPlace } | { allSea: AllSeaView };
const maker: LaidMaker<Ask> = {
  version: `${seaMaker.version} ${allSeaMaker.version} reef-growth-4`,
  scene: a => 'reef' in a ? reefForm(a.reef) : 'garden' in a ? reefPlaceScene(a.garden) : 'sea' in a ? seaMaker.scene(a) : 'rock' in a ? rockScene(a.rock) : allSeaMaker.scene(a),
};
export const allSeaLaid = (allSea: AllSeaView) => shapesOf({ allSea }, allSeaScene(allSea));
export const seaLaid = (sea: SeaPlace) => shapesOf({ sea }, seaScene(sea));
export const rockLaid = (rock: SeaPlace) => shapesOf({ rock }, rockScene(rock));
export const gardenLaid = (garden: ReefPlace) => shapesOf({ garden }, reefPlaceScene(garden));
const NO_LIFE: SeaLife = { eye: [0, 0, 0], azimuthDeg: 0, pitchDeg: 0, fovDeg: 0, light: 0, hides: [], meshes: [], copies: [], embers: [] };
function lifeAt(sea: SeaView) {
  if (isReef(sea)) return { life: NO_LIFE, laid: gardenLaid(sea) };
  if (isAllSea(sea)) { const place = sea.slice(8) as AllSeaPlace; return { life: allSeaScene(place).life, laid: allSeaLaid(place) }; }
  return { life: seaScene(sea).life, laid: [...seaLaid(sea), ...rockLaid(sea)] };
}
const moved = ({ shape, copies }: Laid, by: readonly number[]): Laid => ({ shape, copies: copies.map((c): Copy => { const m = [...c.m]; m[3]! += by[0]!; m[7]! += by[1]!; m[11]! += by[2]!; return { m, tint: c.tint }; }) });
export const seaLife = laidKind('sea-life', maker, {
  under: ['body'], imagined: true, sceneMs: 60000, wears: ['sea', 'bed', 'reef'], soft: (a: Ask) => !('rock' in a),
  wanted: s => s.spheres.some(x => x.land?.place?.sea) ? {} : null,
  layers: [{ cellM: 6000, reachM: 20000 }],
  *items(ctx, cell) {
    const made = ctx.body && madeCell(ctx.body, cell), sea = ctx.body?.land?.place?.sea; if (!made || !sea || !made.uv(made.there(0, 0, 0))) return;
    const top = made.own(made.there(0, 0, 0)), at = made.own(made.there(0, 0, -seaSeen(sea).under)), place = { frame: cell.frame, offset: [...made.origin] as [number, number, number], turn: made.turn }, by = (p: readonly number[], o: readonly number[]) => p.map((v, k) => v + o[k]!) as never;
    const { life, laid } = lifeAt(sea);
    let n = 0, lamps = [...seaLamps(life).map(l => ({ ...l, p: by(l.p, at) })), ...eyeLamps(sea).map(l => ({ ...l, p: by(l.p, top) }))];
    for (const l of laid) { yield item(n++, place, moved(l, at), [], lamps); lamps = []; }
  },
});
