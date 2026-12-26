/** Arriving in a system: every guide that belongs to it, made at once from its record. The guides of its worlds are made when asked for, one at a time. */
import type { Home, World } from './shapes';
import type { Guide } from './record';
import { lifeGuide } from './layers/life';
import { peopleGuide } from './layers/people';
import { worldGuide } from './layers/places';
import { systemGuide, type SystemInput } from './layers/system';
import { stateOf } from './standin/world';

export interface Body { id: string; name: string; world: World; planet: number; moon?: number }
export function bodiesOf(o: SystemInput): Body[] {
  return o.system.worlds.flatMap((w, i) => [{ id: `${o.id}/p${i + 1}`, name: o.names[i]!.name, world: w, planet: i }, ...w.moons.map((m, j) => ({ id: `${o.id}/p${i + 1}/m${j + 1}`, name: o.names[i]!.moons[j]!, world: m, planet: i, moon: j }))]);
}
/** Places and weather, then life, then people, as far as there are any. */
export function guidesOfBody(o: SystemInput, b: Body, home: Pick<Home, 'people'>): Guide[] {
  const up = o.system.worlds[b.planet]!, days = b.moon === undefined ? 0 : 2 * Math.PI * Math.sqrt((b.world.far * 1e6) ** 3 / (3.986e14 * up.mass)) / 86400;
  const state = stateOf(b.world, o.system.suns, o.age, b.moon === undefined ? undefined : { days, au: up.far }), sky = b.moon === undefined ? {} : { over: { name: o.names[b.planet]!.name, deg: 2 * up.radius * 6371 / (b.world.far * 1000) * 57.29577951308232 } };
  const lex = b.world.people ? home.people(b.world) : null, word = (i: number) => lex?.word(i) ?? null, parent = { guide: o.id, page: b.id }, out: Guide[] = [worldGuide({ id: b.id, parent, title: b.name, world: b.world, state, sky, ...(lex && { own: word }) })];
  if (state.life) out.push(lifeGuide({ id: b.id, parent, title: b.name, world: b.world, state }));
  const folk = state.people ? peopleGuide({ id: b.id, parent, title: b.name, world: b.world, state, word }) : null; if (folk) out.push(folk);
  return out.filter(g => g.pages.length);
}
export function* guidesOf(o: SystemInput, home: Pick<Home, 'people'>): Generator<Guide> { yield systemGuide(o); for (const b of bodiesOf(o)) yield* guidesOfBody(o, b, home); }
