import { heard } from '../../../core/workers/spawn';
import type { Works } from '../../../makers/built/space-works/gives';
import type { Frame } from '../../../core/physics/frames/coordinates';
import type { StarSystem } from '../../../universe/systems/record';
import type { Answer, PlaceAsked } from '../../../universe/address/faces';
import { placeParts, touches } from '../../../universe/address/place-key';
import { answerWords } from '../../simulate/settlements/face-fault';
import type { OpenWorld, WorldHost } from '../level/open-world';
import type { SystemStar } from '../level/system';
import { makeSpaceWorksLevels } from './levels';

interface Reading {
  readonly asked: PlaceAsked;
  answer?: Answer<Works>;
}

const root = 'space-works/system';

export async function openSpaceWorks(host: WorldHost, orbitalFrame: (frame: Frame, system: StarSystem) => Frame): Promise<OpenWorld> {
  const taken = await host.take('works');
  if (!taken.ok) return { roots: [], faults: [answerWords(taken.error)], levels: () => ({}) };
  const face = taken.value, readings = new Map<string, Reading>();
  let showSwarm = false;
  let seen = new Set<string>();
  face.moved?.(addresses => {
    for (const address of readings.keys()) if (touches(addresses, address)) readings.delete(address);
    host.wake();
  });

  async function read(reading: Reading) {
    const answer = await face.of(reading.asked);
    if (readings.get(reading.asked.address) !== reading) return;
    reading.answer = answer;
    host.wake();
  }

  const tree = makeSpaceWorksLevels((parent, eye) => {
    if (!('materialize' in parent)) return [];
    const star = parent as SystemStar;
    const place = placeParts(star.address);
    if (!place.ok || !place.value.star || place.value.body) return [];
    seen.add(star.address);
    let reading = readings.get(star.address);
    if (reading?.asked.moment !== eye.time) {
      reading = { asked: { address: star.address, moment: eye.time } };
      readings.set(star.address, reading);
      heard(read(reading), 'Reading space works at ' + star.address);
    }
    if (!reading.answer?.ok || !reading.answer.value.present) return [];
    const view = star.materialize();
    if (!view) return [];
    const works = reading.answer.value, { system } = works;
    return [{ works, system, showSwarm, systemFrame: orbitalFrame(view.scene.frame, system) }];
  });
  return {
    roots: [root],
    levels: () => tree.levels,
    begin(request) {
      showSwarm = request.debug.system === 'space-works/swarm';
      for (const address of readings.keys()) if (!seen.has(address)) readings.delete(address);
      seen = new Set();
      tree.resetCost();
    },
    get late() { return [...seen].filter(address => !readings.get(address)?.answer); },
    get faults() {
      return [...seen].flatMap(address => {
        const answer = readings.get(address)?.answer;
        return answer && !answer.ok && answer.error.kind !== 'nothing-there' ? [address + ' ' + answerWords(answer.error)] : [];
      });
    },
  };
}
