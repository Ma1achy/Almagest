import { SITE, type KindScene } from '../../engine/scene';
import { livingPlace } from '../../makers/flora/sites/all';
import { type Tile, tilesOf } from './index';

let made: KindScene<Tile>['items'] | undefined;
const cave = () => livingPlace('n-cave'), at = (p: readonly number[]) => [p[0]!, p[1]!, p[2]! - cave().base(0, 0)] as [number, number, number];
/** The roof alone, over level ground. The cave itself is the place n-cave. */
export const scenes: readonly KindScene<Tile>[] = [{
  name: 'cave roof', heavy: true, like: ['niches-images/final/cave'], sun: { heightDeg: 34, azimuthDeg: 150 }, fovDeg: 50,
  get items() { return made ??= tilesOf('cave').map((t, n) => ({ n, place: { frame: SITE, offset: at(t.mid), turn: [0, 0, 0, 1] as const }, data: t })) as unknown as NonNullable<typeof made>; }, get eye() { return at(cave().view.eye); }, get to() { return at(cave().view.look); },
}];
