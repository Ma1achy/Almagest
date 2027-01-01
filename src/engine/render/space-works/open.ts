import type { Works } from '../../../makers/built/space-works/gives';
import type { Frame } from '../../../core/physics/frames/coordinates';
import type { StarSystem } from '../../../universe/systems/record';
import { placeParts } from '../../../universe/address/place-key';
import { Readings } from '../../../universe/address/readings';
import { answerWords } from '../../simulate/settlements/face-fault';
import type { OpenWorld, WorldHost } from '../level/open-world';
import type { SystemStar } from '../level/system';
import { LevelPassing, passing } from '../level/passing';
import type { Cell, WorldLevel } from '../level/world';
import { makeSpaceWorksLevels } from './levels';

const root = 'space-works/system';

export async function openSpaceWorks(host: WorldHost, orbitalFrame: (frame: Frame, system: StarSystem) => Frame): Promise<OpenWorld> {
  const taken = await host.take('works');
  if (!taken.ok) return { roots: [], faults: [answerWords(taken.error)], levels: () => ({}) };
  const face = taken.value, readings = new Readings<Works>({ face: 'works', wake: () => host.wake(), read: (asked, watch) => { watch(face); return face.of(asked); } });
  let showSwarm = false;

  const tree = makeSpaceWorksLevels((parent, eye) => {
    if (!('materialize' in parent)) return [];
    const star = parent as SystemStar;
    const place = placeParts(star.address);
    if (!place.ok || !place.value.star || place.value.body) return [];
    const answer = readings.at({ address: star.address, moment: eye.time });
    if (!answer?.ok || !answer.value.present) return [];
    const view = star.materialize();
    if (!view) return [];
    const works = answer.value, { system } = works;
    return [{ works, system, showSwarm, systemFrame: orbitalFrame(view.scene.frame, system) }];
  });
  const levels = passing(tree.levels as Readonly<Record<string, WorldLevel<Cell>>>, new LevelPassing(() => host.wake()));
  return {
    roots: [root],
    levels: () => levels,
    begin(request) {
      showSwarm = request.debug.system === 'space-works/swarm';
      readings.begin();
      tree.resetCost();
    },
    get late() { return readings.late; },
    get faults() { return readings.faults.map(([address, fault]) => address + ' ' + answerWords(fault)); },
  };
}
