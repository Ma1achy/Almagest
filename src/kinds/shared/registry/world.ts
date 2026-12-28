import type { AnyKind } from '../../../engine/run/things/kind';
import { alienAnimal } from '../../life/alien-animal/world';
import { animal } from '../../life/animal/world';
import { beechWood } from '../../life/beech-wood/world';
import { smallLife } from '../../life/small-animals/world';
import { standingMist } from '../../land/standing-mist/world';
import { farWood } from '../../life/forest-canopy/world';
import { alienThings } from '../../life/alien-sites/world';
import { fern } from '../../life/fern/world';
import { floatingIsle } from '../../land/floating-isle/world';
import { fungi } from '../../life/fungi/world';
import { groundPieces } from '../../land/ground-pieces/world';
import { hangingRock } from '../../land/hanging-rock/world';
import { herb } from '../../life/herb/world';
import { laidBuilding } from '../../built/masonry/world';
import { laidThings } from '../../land/crag-pieces/world';
import { looseStones } from '../../land/loose-stones/world';
import { placeThings } from '../../life/habitat-objects/world';
import { rockRoof } from '../../land/rock-roof/world';
import { madeThing } from '../../built/constructed-models/world';
import { works } from '../../built/townscapes/world';
import { ossar } from '../../life/ossar/world';
import { rockPlace } from '../../land/rock-place/world';
import { rockWall } from '../../land/rock-wall/world';
import { spaceShip } from '../../built/space-ship/world';
import { spaceStation } from '../../built/space-station/world';
import { alienWild } from '../../life/alien-vegetation/world';
import { seaIsle } from '../../life/sea-isle/world';
import { seaLife } from '../../life/sea-life/world';
import { thrownMelt } from '../../land/thrown-melt/world';
import { tree } from '../../life/tree/world';
import { template } from '../template/world';

const registered = import.meta.glob<AnyKind>('../../*/*/register-world.ts', { eager: true, import: 'default' });
const sources = import.meta.glob<Readonly<Record<string, unknown>>>(
  ['../../*/*/world.ts', '!./world.ts', '!../../life/red-deer/world.ts'], { eager: true });

export const WORLD_KINDS: readonly AnyKind[] = [
  smallLife, template, looseStones, groundPieces, laidBuilding, tree, farWood, fern, spaceStation, spaceShip, herb, rockWall, beechWood,
  floatingIsle, standingMist, alienThings, alienWild, alienAnimal, rockRoof, placeThings, fungi, hangingRock, thrownMelt, laidThings,
  animal, rockPlace, seaLife, seaIsle, ossar, madeThing, works,
  ...Object.values(registered),
];

export function sourceOfKind(id: string) {
  const kind = WORLD_KINDS.find(kind => kind.id === id);
  const path = kind && Object.keys(sources).find(path => Object.values(sources[path]!).includes(kind));
  return path?.replace(/^\.\.\/(\.\.\/)?/, (_, group) => group ? 'src/kinds/' : 'src/kinds/shared/');
}
