/** Systems of one star, one living planet and a moon, to look at. The planets are the records of record.ts; cloud/port-systems places such planets round any star. */
import { livingSphere, twoSuns, type BodyScene } from '../../../engine/worlds/scene';
import { PICTURED, madeStage } from '../../../makers/made/stage';
import { workNamed, workStage } from '../../../makers/made/works/stage';
import { LAND_VIEWS, landScene } from '../land/views';
import { SYSTEM_LIST } from './systems';
import { OLD_SKIES } from '../../../engine/worlds/light/skies';
import { skyOver } from '../land/coast-sky';
import { WORLDS } from './record';
import { livingScene } from './example';

/** Star systems made for a scene, by the id of their frame; what a link or a picture names comes back by it, as an old landform does (systemOf). What a visitor finds is in ui/search/listed.ts. */
export const SYSTEMS: readonly { id: string; name: string; make: () => BodyScene }[] = SYSTEM_LIST.map(s => ({
  id: s.id, name: s.name,
  make: 'sky' in s ? () => skyOver(s.sky, OLD_SKIES[s.sky]) : 'world' in s ? () => livingScene(s.world) : twoSuns,
}));
function made(name: string): BodyScene { return madeStage(name, (id, at, radiusM) => livingSphere(WORLDS.wet, id, at, radiusM)); }
/** Places of made things that open by name: `made ` a picture, `work ` a building or street. None stands in the list before its picture is judged. */
const named = (id: unknown): BodyScene | null => typeof id === 'string' && id.startsWith('made ') && PICTURED(id.slice(5)) ? made(id.slice(5)) : workNamed(id) ? workStage(workNamed(id)!, livingSphere) : null;
export const systemOf = (id: unknown): BodyScene | null => SYSTEMS.find(s => s.id === id)?.make() ?? (v => v ? landScene(v) : null)(LAND_VIEWS.find(v => v.id === id)) ?? named(id);
