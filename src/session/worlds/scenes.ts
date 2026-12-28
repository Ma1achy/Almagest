import { noteFault } from '../../core/workers/spawn';
import { livingSphere, twoSuns, type BodyScene } from '../../engine/simulate/worlds/scene';
import { PICTURED, madeStage } from './made-stage';
import { workNamed, workStage } from './works-stage';
import { LAND_VIEWS, landScene } from '../../kinds/land/planet/land/views';
import { SYSTEM_LIST } from '../../kinds/land/planet/living/systems';
import { OLD_SKIES } from '../../engine/render/worlds/light/skies';
import { skyOver } from '../../kinds/land/planet/land/coast-sky';
import { WORLDS } from '../../makers/land/planet-sites/living/record';
import { livingScene } from '../../kinds/land/planet/living/example';

export const SYSTEMS: readonly { id: string; name: string; make: () => BodyScene }[] = SYSTEM_LIST.map(s => ({
  id: s.id, name: s.name,
  make: 'sky' in s ? () => skyOver(s.sky, OLD_SKIES[s.sky]) : 'world' in s ? () => livingScene(s.world) : twoSuns,
}));
function made(name: string): BodyScene | null {
  const scene = madeStage(name, (id, at, radiusM) => livingSphere(WORLDS.wet, id, at, radiusM));
  if (scene.ok) return scene.value;
  noteFault(`No view of '${scene.error.name}'.`);
  return null;
}
const named = (id: unknown): BodyScene | null => typeof id === 'string' && id.startsWith('made ') && PICTURED(id.slice(5)) ? made(id.slice(5)) : workNamed(id) ? workStage(workNamed(id)!, livingSphere) : null;
export const systemOf = (id: unknown): BodyScene | null => SYSTEMS.find(s => s.id === id)?.make() ?? (v => v ? landScene(v) : null)(LAND_VIEWS.find(v => v.id === id)) ?? named(id);
