import { NOW } from '../../../../src/universe/catalogue/index';
import { uniform } from '../../../../src/universe/census/chance';
import { hasPlants, livingPlanet, plantsOn } from '../../../../src/makers/land/planet-sites/living/of-body';
import { makeSystem } from '../../../../src/universe/systems/make';
import { FieldSource } from '../../../../src/search/field/site';
import { specOf } from '../../../../src/search/find/match';
import type { StarAt } from '../../../../src/names/place/where';

export function catalogueSample() {
  const source = new FieldSource(1);
  const galaxy = source.sky.search({ kinds: ['spiral', 'barred spiral'], satellite: false, merging: false, logHalo: [11.8, 12.8] },
    NOW.origin, 1)[0]!;
  const field = source.far.field(galaxy)!;
  const stars: StarAt[] = [];
  for (let k = 0; stars.length < 400; k++) stars.push(...field.ring([0, 0, 0], k));
  const rank = (s: StarAt) => uniform({ hi: Math.floor(s.seed / 2 ** 32), lo: s.seed >>> 0 }, 0);
  stars.sort((a, b) => rank(a) - rank(b));
  function findWorld() {
    for (const star of stars) {
      const system = makeSystem(specOf(star));
      for (const b of system.bodies) if (b.kind === 'planet' && b.make === 'sea') {
        const p = livingPlanet(system, b);
        if (hasPlants(p) && plantsOn(p).green) return source.host({ galaxy, star: star.in!, ticks: '0', body: b.id });
      }
    }
    throw Error('Search a wider ring for a planet with plants');
  }
  return { source, galaxy, field, stars, findWorld };
}
