import { describe, expect, it, vi } from 'vitest';
import { wildOn } from '../../../../../src/kinds/life/alien-plants/index';
import { herb } from '../../../../../src/kinds/life/herb/index';
import { livingPlanet, plantsOn } from '../../../../../src/makers/land/planet-sites/living/of-body';
import { landPlantEra } from '../../../../../src/makers/life/flora/sites/era';
import { placed, systemFrame } from '../../../../../src/session/star-systems/scene';
import { sceneFrame } from '../../../../../src/universe/time/scene-frames';
import * as common from '../../../../../src/universe/common';
import { NONE, withLife, type Common } from '../../../../../src/universe/common';
import { GROUPS, LIFE_KEYS, LIFE_WORDS, lifeOn, needs } from '../../../../../src/search/catalogue/lives';
import { outward } from '../../../../../src/universe/systems/orbits/outward';
import { places } from '../../../../../src/universe/systems/orbits/orbit';
import type { Body, StarSystem, Vector3 } from '../../../../../src/universe/systems/record';
import { craftAt } from '../../../../../src/search/catalogue/craft';
import { findPlaces } from '../../../../../src/search/find/verb';
import { factsFace } from '../../../../../src/session/inquiry/facts';
import { succeeded } from '../../../../../src/core/result';
import type { FaceName, Faces, Take } from '../../../../../src/universe/address/faces';
import { valueOf } from '../../../names/value';
import { datedHome } from '../../built/space-works/home';
import { ALL, every, systemsOf, told } from './sample';

const SOME: Common = { imagined: .4, peoples: .5 };
const systems = systemsOf();
function sceneAt(s: StarSystem, b: Body) { const p = outward(s)(places(s, 0n).get(b.id)!), eye: Vector3 = [p[0] + 4 * b.radius, p[1], p[2]]; return placed(s, systemFrame(s, sceneFrame(1), [1, 1, 1]), 0n, eye); }

describe('what lives where', () => {
  it('does not name land plants where the world is still in its marine era', () => {
    const seas = systems.flatMap(s => s.bodies.filter(b => b.make === 'sea').map(b => ({ s, b, planet: livingPlanet(s, b) })));
    const site = seas.find(({ planet }) => plantsOn(planet).green === true && !landPlantEra(planet));
    expect(site).toBeDefined();
    const { s, b } = site!;
    expect(lifeOn(s, b, NONE)?.ordinary).toBeUndefined();
    const ball = sceneAt(s, b).spheres.find(sphere => sphere.id === b.id)!;
    expect(herb.wanted!({ spheres: [ball] } as never)).toBeNull();
  });

  it('is what the engine puts there, for worlds with and without', () => {
    const sea = systems.flatMap(s => s.bodies.filter(b => b.make === 'sea' || b.make === 'rock' && b.warmth > 240 && b.warmth < 330).map(b => ({ s, b })));
    const sample = every(sea, 150);
    for (const how of [NONE, SOME, ALL]) {
      let yes = 0;
      for (const { s, b } of sample) {
        const own = withLife(s, how), at = own.bodies.find(x => x.id === b.id)!, life = lifeOn(s, b, how), scene = sceneAt(own, at), ball = scene.spheres.find(x => x.id === b.id)!;
        if (life?.ordinary) expect(herb.wanted!({ spheres: [ball] } as never), b.id).toBeTruthy(); else if (herb.wanted!({ spheres: [ball] } as never)) expect(plantsOn(livingPlanet(own, at)).green).toBe(false); expect(!!life?.imagined).toBe(!!wildOn(ball.land)); if (life?.ordinary) yes++;

      }
      expect(yes).toBeGreaterThan(10);
    }
  });
  it('names the imagined plants that cold tectonic land can hold', () => {
    const system = systems[52123 - 52000]!;
    const body = system.bodies.find(b => b.id === 'A5')!;
    const carrying = withLife(system, ALL);
    const inhabited = carrying.bodies.find(b => b.id === body.id)!;
    const planet = livingPlanet(carrying, inhabited);
    expect(planet.tectonics).toBeDefined();
    expect(plantsOn(planet).green).toBe(false);
    const ball = sceneAt(carrying, inhabited).spheres.find(sphere => sphere.id === body.id)!;
    expect(wildOn(ball.land)?.name).toBe('sel');
    expect(lifeOn(system, body, ALL)).toMatchObject({ imagined: ['plants'], land: 'sel', may: ['imagined'] });
    expect(lifeOn(system, body, NONE)?.imagined).toBeUndefined();
  });

  it('finds the stations that stand at the requested date', async () => {
    const { system, home, address, early, moment, take, universe } = await datedHome();
    const stations = valueOf(await craftAt(take, { address, moment }));
    expect(stations.length).toBeGreaterThan(0);
    for (const body of system.bodies) {
      const present = lifeOn(system, body, ALL, stations)?.peoples?.includes('stations') ?? false;
      expect(present).toBe(stations.some(craft => craft.station.record.placement.hostBodyId === body.id));
    }
    expect(lifeOn(system, home, NONE, stations)?.peoples).toBeUndefined();

    const facts = factsFace(take, universe);
    const from: Take = async <F extends FaceName>(name: F) => name === 'facts' ? succeeded(facts as Faces[F]) : take(name);
    const ask = { args: ['station'], flags: {}, address, take: from, ...universe };
    const later = valueOf(await findPlaces({ ...ask, moment }));
    expect(later.matches.map(match => match.address)).toEqual(stations.map(craft => craft.station.record.address));
    const first = valueOf(await findPlaces({ ...ask, moment: early }));
    expect(first.matches).toEqual([]);
    const ships = valueOf(await findPlaces({ ...ask, args: ['ship'], moment }));
    expect(ships.matches).toEqual([]);
    expect(ships.unavailable).toContainEqual({
      address, stage: 'ship', fault: { kind: 'part-not-in-yet', what: 'a catalogue of ships in flight' },
    });
  });

  it('is the same however often and in whatever order it is asked, and leaves the record alone', () => {
    const s = systems.find(q => q.bodies.some(b => lifeOn(q, b, ALL)?.imagined))!, before = JSON.stringify(s), a = s.bodies.map(b => JSON.stringify(lifeOn(s, b, ALL))); s.bodies.forEach(b => lifeOn(s, b, NONE)); expect([...s.bodies].reverse().map(b => JSON.stringify(lifeOn(s, b, ALL))).reverse()).toEqual(a); expect(JSON.stringify(s)).toBe(before);
    for (const b of s.bodies) { expect(lifeOn(s, b, NONE)?.imagined).toBeUndefined(); expect(lifeOn(s, b, NONE)?.peoples).toBeUndefined(); expect(lifeOn(s, b, NONE)?.ordinary).toEqual(lifeOn(s, b, ALL)?.ordinary); }
  });
  it('marks locked ocean worlds whose small warm cap may lie in the sea as uncertain rather than sure', () => {
    for (const [seed, id] of [[52694, 'B2'], [53808, 'B6']] as const) {
      const s = systems[seed - 52000]!, b = s.bodies.find(x => x.id === id)!;
      const p = livingPlanet(withLife(s, ALL), b), life = lifeOn(s, b, ALL)!;
      expect(p.still).toBe(true);
      expect(p.water).toBeGreaterThan(0.9);
      expect(plantsOn(p)).toEqual({ green: 'may', woods: 'may' });
      expect(life.may).toEqual(expect.arrayContaining(['plants', 'forests']));
    }
  });
});
describe('the words', () => {
  it('that are said are those with a maker, and the page is told which setting one wants', () => {
    for (const x of told(systems)) for (const g of GROUPS) for (const w of x.life[g] ?? []) expect(LIFE_WORDS[w].answered as readonly string[]).toContain(g);
    for (const k of LIFE_KEYS) { expect(LIFE_WORDS[k].label).not.toBe(''); for (const g of LIFE_WORDS[k].answered) expect(LIFE_WORDS[k].of as readonly string[]).toContain(g); }
    expect(needs('plants', NONE)).toBeNull(); expect(needs('fungi', NONE)).toBe('imagined'); expect(needs('stations', { imagined: 1, peoples: 0 })).toBe('peoples'); expect(needs('ships', SOME)).toBeNull(); expect(needs('animals', NONE)).toBeNull();
  });
  it('ask for the carriers only once per system across all its bodies', () => {
    const fresh = systemsOf();
    const carriers = vi.spyOn(common, 'withLife');
    try {
      let worlds = 0;
      for (const s of fresh) {
        for (const b of s.bodies) if (lifeOn(s, b, ALL)) worlds++;
        expect(carriers).toHaveBeenCalledTimes(1);
        carriers.mockClear();
      }
      expect(worlds).toBeGreaterThan(0);
    } finally { carriers.mockRestore(); }
  });
});
