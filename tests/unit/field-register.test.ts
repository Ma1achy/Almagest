import { expect, it } from 'vitest';
import { fieldTable, fields, fieldOf, fieldAnswer, readField } from '../../src/search/fields';
import { fieldSite } from '../../src/search/field-site';
import { scales } from '../../src/search/field';
import { catalogueSample } from './field-catalogue';
import { ELEMENTS } from '../../src/makers/galaxy/physics/abundances';
import { direction } from '../../src/core/cube';
import { AU } from '../../src/universe/systems/record';
import { mpcOf } from '../../src/universe/catalogue';

it('has one cause graph with callable makers and explicit gaps at every scale', () => {
  expect(JSON.parse(JSON.stringify(fieldTable))).toEqual(fieldTable);
  const done = new Set<string>();
  function visit(id: string, path: string[]) {
    if (done.has(id)) return;
    expect(path).not.toContain(id);
    const field = fieldOf(id);
    expect(!!field.sample).toBe(field.state !== 'not in yet');
    if (field.sample) {
      expect(field.unit && field.finest && field.cost && field.range).toBeTruthy();
      for (const k of field.reads) {
        expect(fieldOf(k).sample).toBeDefined();
        visit(k, [...path, id]);
      }
    }
    done.add(id);
  }
  fields.forEach(f => visit(f.id, []));
  expect(done.size).toBe(fields.length);
  for (const scale of scales) expect(new Set(fields.filter(f => f.scale === scale).map(f => f.family)))
    .toEqual(new Set(['physics', 'chemistry', 'generation']));
});

it('reads the actual seed one catalogue from the web to root level in any order', () => {
  const { findWorld } = catalogueSample(), host = findWorld(), region = host.regions().keys().next().value;
  const site = fieldSite(host.source.host({ ...host.address, region, belt: host.system()!.belts[0]?.id }), {
    discKpc: [1, 0, 0], dir: direction(0, .25, .25), systemM: [AU, 0, 0], webMpc: mpcOf(host.record()!.place),
  });
  const values = new Map(fields.map(f => [f.id, readField(f, site)]));
  for (const f of [...fields].reverse()) expect(readField(f, site), f.id).toEqual(values.get(f.id));
  console.log('Catalogue', host.address, 'regions', host.regions().size, 'missing here',
    fields.filter(f => f.sample && values.get(f.id) === null).map(f => f.id));
  expect(values.get('ground.height')).toEqual(expect.any(Number));
  expect(values.get('ground.wet')).toEqual(expect.any(Number));
  expect(values.get('system.metals')).toBe(host.star()!.metals);
  expect(values.get('planet.core')).toBeNull();
  expect(values.get('planet.iron')).toEqual(expect.any(Number));
  expect(values.get('nebula.heat')).toBeGreaterThan(0);
  expect(values.get('galaxy.Na')).toBeGreaterThan(0);
  expect(values.get('nebula.mass')).toBeGreaterThan(0);
  const sum = (keys: string[]) => keys.reduce((n, k) => n + (values.get(k) as number), 0);
  // source: scene/crowd.ts includes the dim and dead at a mean half a solar mass.
  expect(.5 * (values.get('galaxy.starCount') as number) / (values.get('galaxy.stars') as number)).toBeCloseTo(1, 8);
  expect(sum(['H', ...ELEMENTS].map(el => 'galaxy.' + el))).toBeCloseTo(1, 13);
  expect(sum(['co2', 'o2', 'n2', 'ch4', 'h2', 'he', 'so2'].map(k => 'planet.' + k))).toBeCloseTo(1, 13);
  expect(sum(Array.from({ length: 8 }, (_, i) => 'ground.matter' + i))).toBeCloseTo(1, 13);
  const dry = host.system()!.bodies.filter(b => b.kind === 'dwarf' || b.kind === 'planet' && !b.air)
    .map(b => host.source.host({ ...host.address, body: b.id })).find(h => h.world()?.law);
  expect(dry).toBeDefined();
  const drySite = fieldSite(dry!, { dir: direction(0, .25, .25) });
  expect(readField(fieldOf('ground.craters'), drySite)).toBeGreaterThanOrEqual(0);
  expect(readField(fieldOf('ground.water'), drySite)).toBeNull();
  expect(readField(fieldOf('ground.matter6'), drySite)).toBeNull();
  const answer = fieldAnswer(host, 'planet.gravity', {});
  expect(JSON.parse(JSON.stringify(answer))).toEqual(answer);
  expect(answer.causes.map(c => c.value)).toEqual([host.body()!.mass, host.body()!.radius]);
}, 120000);
