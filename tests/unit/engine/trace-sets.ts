import { LAND_VIEWS } from '../../../src/kinds/planet/land/views';
import { SYSTEMS, systemOf } from '../../../src/kinds/planet/living/scenes';
import { partsWanted } from '../../../src/engine/body/pass';
import { ORDER } from '../../../src/engine/body/parts';
import { placed, systemFrame } from '../../../src/engine/body/system';
import { sceneFrame } from '../../../src/universe/scene-frames';
import { makeSystem } from '../../../src/universe/systems/make';

export function sets(): Map<string, string> {
  const out = new Map([['', 'nothing']]), add = (ids: readonly string[], who: string) => { for (const more of [[], ['close'], ['mist']]) for (const things of [[], ['thingsun']]) { const k = ORDER.filter(id => ids.includes(id) || more.includes(id) || things.includes(id)).join('+'); if (!out.has(k)) out.set(k, who); } };
  for (const s of [...SYSTEMS, ...LAND_VIEWS]) add(partsWanted(systemOf(s.id)!), s.id);
  for (let seed = 1; seed <= 60; seed++) {
    const s = makeSystem({ seed, mass: 0.3 + (seed * 0.37) % 1.4, age: 4.6, metals: 0 }), ids = partsWanted(placed(s, systemFrame(s, sceneFrame(3), [1, 2, 0.1]), 0n, null));
    add(ids, `system ${seed}`); add([...ids, 'living'], `system ${seed}, on a living world`);
  }
  return out;
}
