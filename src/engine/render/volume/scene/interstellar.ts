import { attemptAsync } from '../../../../core/result';
import { heard } from '../../../../core/workers/spawn';
import type { GasLevels, Nebulae } from '../../../../makers/cosmos/galaxy/physics/nebular/gives';
import type { Answer, AnswerFault, PlaceAsked } from '../../../../universe/address/faces';
import { touches } from '../../../../universe/address/place-key';
import type { OpenWorld, WorldHost } from '../../level/open-world';
import type { Cell, WorldLevel } from '../../level/world';
import type { StarHome } from '../../star-life/level';
import { outlines, type Fronts } from './outlines';
import { layers } from './layers';

interface Pending extends PlaceAsked {
  face: 'nebulae' | 'gas-levels';
  used: boolean;
  stop?: () => void;
  answer?: Answer<GasLevels | Nebulae>;
}

export function interstellar(host: WorldHost): OpenWorld {
  const pending = new Map<string, Pending>(), drawn = new Map<string, object>();
  const faults: string[] = [];
  let changed = false;
  function forget(entry: Pending) {
    entry.stop?.();
    pending.delete(entry.address);
  }
  async function read(entry: Pending): Promise<Answer<GasLevels | Nebulae>> {
    const face = await host.take(entry.face);
    if (!face.ok) return face;
    const { address, moment } = entry;
    if (pending.get(address) === entry) entry.stop = face.value.moved?.(moved => {
      if (pending.get(address) === entry && touches(moved, address)) {
        forget(entry);
        changed = true;
        host.wake();
      }
    });
    return face.value.of({ address, moment });
  }
  async function load(entry: Pending) {
    const result = await attemptAsync(() => read(entry),
      (why): AnswerFault => ({ kind: 'not-loaded', face: entry.face, why: String(why) }));
    if (pending.get(entry.address) !== entry) return;
    entry.answer = result.ok ? result.value : result;
    changed = true;
    host.wake();
  }
  const tell = (fault: AnswerFault) => faults.push(JSON.stringify(fault));
  return {
    roots: ['interstellar'],
    begin(request) {
      changed = false;
      drawn.clear();
      faults.length = 0;
      for (const entry of pending.values()) {
        const view = entry.face === 'nebulae' ? 'fronts' : 'layers';
        if (!entry.used || request.time !== entry.moment || request.debug.system !== 'interstellar/' + view) forget(entry);
        entry.used = false;
      }
    },
    get late() { return [...pending.values()].filter(entry => entry.used && !entry.answer).map(entry => entry.address); },
    get faults() { return faults; },
    get held() { return { pending, drawn }; },
    news: () => changed,
    about: key => drawn.get(key),
    levels({ request }): Record<string, WorldLevel<Cell>> {
      const view = request.debug.system;
      if (view !== 'interstellar/fronts' && view !== 'interstellar/layers') return {};
      const face = view === 'interstellar/fronts' ? 'nebulae' : 'gas-levels';
      const level: WorldLevel<StarHome | Fronts, StarHome> = {
        *here(home, eye) {
          const { address } = home;
          let entry = pending.get(address);
          if (!entry) {
            entry = { address, moment: eye.time, used: true, face };
            pending.set(address, entry);
            heard(load(entry), 'Interstellar matter at ' + address);
          }
          entry.used = true;
          if (entry.answer?.ok) {
            const field = entry.answer.value;
            if ('children' in field) yield { address, field, frame: home.galaxy.frame, radiusM: home.radiusM, distanceM: home.distanceM };
            else yield home;
          } else if (entry.answer) tell(entry.answer.error);
        },
        size: ({ radiusM, distanceM }) => ({ radiusM, distanceM, errorM: 0 }),
        children: () => [],
        attached: item => 'field' in item ? ['interstellar/fronts'] : [],
        flat(home, eye, out) {
          if ('field' in home) return;
          const result = pending.get(home.address)?.answer;
          if (!result?.ok) return;
          const field = result.value;
          layers(home, eye, out, field, drawn, tell);
        },
      };
      return { interstellar: level, 'interstellar/fronts': outlines(drawn) };
    },
  };
}
