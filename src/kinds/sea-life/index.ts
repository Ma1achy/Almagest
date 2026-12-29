/**
 * What lives in the seas of other worlds: swimmers, shoals, jellies, stalks, reef builders, rafts, the small lights of the deep (src/alien-seas), and the porters and animals of a world that is all sea. Imagined. It has no place of its own until water can hold things
 * below its surface: then the sea of a world says which of these it is.
 */
import type { LaidMaker } from '../../craft/laid/scene';
import { laidKind, shapesOf } from '../../craft/laid/kind';
import { allSeaMaker, allSeaScene, type AllSeaView } from '../../alien-seas/all-sea';
import { seaMaker, seaScene, type SeaPlace } from '../../alien-seas/seas';

type Ask = { sea: SeaPlace } | { allSea: AllSeaView };
const maker: LaidMaker<Ask> = { version: `${seaMaker.version} ${allSeaMaker.version}`, scene: a => 'sea' in a ? seaMaker.scene(a) : allSeaMaker.scene(a) };
export const allSeaLaid = (allSea: AllSeaView) => shapesOf({ allSea }, allSeaScene(allSea));
export const seaLaid = (sea: SeaPlace) => shapesOf({ sea }, seaScene(sea));
export const seaLife = laidKind('sea-life', maker, { under: ['body'], imagined: true, sceneMs: 60000, layers: [{ cellM: 6000, reachM: 1 }], *items() { /* none yet */ } });
