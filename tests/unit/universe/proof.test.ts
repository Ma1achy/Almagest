import { scheduler } from 'node:timers/promises';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { HOME } from '../../../src/session/universe';
import { keyOf, mpcOf, placeOf } from '../../../src/universe/catalogue/index';
import { defaultCosmology } from '../../../src/core/physics/cosmology';
import { AU } from '../../../src/universe/systems/record';
import {
  distanceMpc, homeOf, lightYears, newSky, randomStop, route, sighting, type Stop,
} from '../../../src/app/measure/bench/proof/catalogue.dev';
import { compare, floatBits } from '../../../tools/measure/proof/check';
import { figures } from '../../../src/app/measure/bench/proof/figures.dev';
import { tables } from '../../../src/app/measure/bench/proof/tables.dev';
import { visit, type Visit } from '../../../src/app/measure/bench/proof/visit.dev';

const cosmos = defaultCosmology();

describe('Catalogue visits from HOME', () => {
  it('samples ten increasing distances on each of three rays, plus seeded far places', () => {
    const origin = placeOf([0, 0, 0]);
    const stops = route(origin);
    expect(stops[0]?.fixed).toEqual(HOME);
    expect(route(origin)).toEqual(stops);
    const axes = new Set<string>();
    for (const prefix of ['A', 'B', 'C']) {
      const ray = stops.filter(stop => stop.id.startsWith(prefix));
      expect(ray).toHaveLength(10);
      const distances = ray.map(stop => distanceMpc(origin, stop.center));
      expect(distances).toEqual([...new Set(distances)].sort((a, b) => a - b));
      expect(lightYears(distances[9]!)).toBeGreaterThan(5e10);
      axes.add(mpcOf(ray[9]!.center).join());
    }
    expect(axes.size).toBe(3);
    expect(stops.filter(s => s.id.startsWith('R') && lightYears(distanceMpc(origin, s.center)) > 1e11)).toHaveLength(4);
  });

  describe('The same places in reverse order', () => {
    const first = newSky(false), second = newSky(true);
    let home: ReturnType<typeof homeOf>, stops: Stop[], cone: ReturnType<typeof sighting>;
    const visits = new Map<string, Visit>();
    const digests = new Map<string, string>();

    afterEach(() => scheduler.yield());

    beforeAll(() => {
      home = homeOf(first);
      const [x, y, z] = mpcOf(home);
      cone = sighting(first, home, false);
      stops = [
        { id: 'HOME', center: home, fixed: HOME },
        { id: 'east', center: placeOf([x + 2528, y, z]) },
        randomStop(home, 12_000_000, 0),
        cone.stop,
      ];
    });

    function initial(i: number) {
      const stop = stops[i]!;
      if (!visits.has(stop.id)) visits.set(stop.id, visit(first, stop, false));
      return visits.get(stop.id)!;
    }

    function verified(i: number) {
      const a = initial(i);
      if (!digests.has(a.stop.id)) {
        const b = visit(second, a.stop, true);
        expect(floatBits(a.heightM)).toBe(floatBits(b.heightM));
        expect(Object.is(a.heightM, b.heightM)).toBe(true);
        digests.set(a.stop.id, compare(a.stop.id, a, b));
      }
      return a;
    }

    const names = ['HOME', 'east', 'R1', 'CONE'];
    names.forEach((name, i) => it('opens a star system and planet at ' + name, () => {
      const a = initial(i);
      expect(a.stop.id).toBe(name);
      const minimumLy = [0, 8e9, 3.9e13, 3.3e9];
      expect(lightYears(distanceMpc(home, a.record.place))).toBeGreaterThanOrEqual(minimumLy[i]!);
      expect(a.galaxies.some(r => keyOf(r.address) === keyOf(a.record.address))).toBe(true);
      expect(a.cells[4]!.stars).toContainEqual(a.star);
      expect(a.number).toMatch(/^UnS /);
      expect(a.star.in[0]).toBeGreaterThanOrEqual(6);
      expect(a.system.spec.seed).toBe(a.star.seed);
      expect(a.system.bodies).toContainEqual(a.planet);
      expect(a.planet.kind).toBe('planet');
      expect(Number.isFinite(a.heightM)).toBe(true);
    }));

    for (let i = names.length - 1; i >= 0; i--) it('reopens everything exactly from a neighbour of ' + names[i], () => {
      expect(verified(i).stop.id).toBe(names[i]);
    });

    it('visits distinct stars and includes stars outside their birth cell', () => {
      expect(initial(0).outside).toBeGreaterThan(0);
      expect(new Set(stops.map((_, i) => initial(i).star.seed)).size).toBe(stops.length);
    });

    it('picks a projected past galaxy and distinguishes a satellite which has since merged', () => {
      const other = sighting(second, homeOf(second), true);
      compare('cone', cone, other);
      expect(lightYears(cone.distanceMpc)).toBeGreaterThan(3.3e9);
      expect(cone.counts.galaxies).toBeGreaterThan(0);
      expect(cone.seen.eta).toBeLessThan(cosmos.etaNowMpc);
      expect(cone.today.eta).toBe(cosmos.etaNowMpc);
      expect(cone.seen.galaxy.name).toEqual(cone.today.galaxy.name);
      const satellite = cone.records.find(r => r.address.path.length > 1)!;
      expect(second.recordNow(satellite.address, cosmos.etaNowMpc)).toMatchObject({ ok: false, error: { kind: 'merged', message: 'It has merged by then' } });
      const a = verified(3);
      expect(a.record).toEqual(cone.today);
      expect(a.system.bodies.some(body => (body.orbit?.a ?? 0) > 0.01 * AU)).toBe(true);
      expect(a.planet.kind).toBe('planet');
      expect(a.page?.height.length).toBeGreaterThan(0);
    });

    it('draws the same measurements it lists in the tables', () => {
      const a = verified(3), start = verified(0);
      const sample = { home, cone, visits: [start, a], digests };
      const output = tables(sample);
      expect(output['table.tsv']).toContain(floatBits(a.heightM));
      expect(output['cone.tsv']).toContain(keyOf(a.record.address));
      expect(output['galaxies.tsv'].trim().split('\n')).toHaveLength(1 + start.rows.count + a.rows.count);
      const stars = sample.visits.flatMap(v => v.cells).flatMap(c => c.stars);
      expect(output['stars.tsv'].trim().split('\n')).toHaveLength(1 + stars.length);
      const pictures = figures(sample);
      expect(Object.keys(pictures)).toHaveLength(5);
      for (const svg of Object.values(pictures)) {
        expect(svg).toMatch(/^<svg .*<\/svg>\s*$/s);
        expect(svg).not.toMatch(/NaN|undefined|Infinity/);
      }
      expect(pictures['scale-2-galaxies.svg']).toContain(keyOf(a.record.address));
      expect(pictures['scale-3-star-cells.svg']).toContain(String(a.star.seed));
      expect(pictures['scale-4-system.svg']).toContain(a.planet.id);
      expect(pictures['scale-5-planet-ground.svg']).toContain(floatBits(a.heightM));
    });
  });

  it('rejects a changed float, an undefined field and a different packed NaN', () => {
    expect(() => compare('height', { m: 0 }, { m: -0 })).toThrow();
    expect(() => compare('field', { a: undefined }, {})).toThrow();
    const block = (word: number) => new Float32Array(Uint32Array.of(word).buffer);
    expect(() => compare('stars', { block: block(0x7fc00001) }, { block: block(0x7fc00002) })).toThrow();
  });
});
