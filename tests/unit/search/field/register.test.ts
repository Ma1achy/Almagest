import type { Field } from '../../../../src/search/field';
import { valueOf } from '../../names/value';
import { regionMembers } from '../../../../src/makers/cosmos/galaxy/scene/regions/region-members';
import { expect, it } from 'vitest';
import { fieldTable, fields, fieldOf, fieldAnswer, readField } from '../../../../src/search/fields';
import { fieldSite } from '../../../../src/search/field/site';
import { scales } from '../../../../src/search/field';
import { catalogueSample } from './catalogue';
import { elements } from '../../../../src/universe/elements';
import { layers } from '../../../../src/universe/systems/air/layers';
import { direction } from '../../../../src/core/math/geometry/cube';
import { AU } from '../../../../src/universe/systems/record';
import { mpcOf } from '../../../../src/universe/catalogue/index';

it('has one cause graph with callable makers and explicit gaps at every scale', () => {
  expect(JSON.parse(JSON.stringify(fieldTable))).toEqual(fieldTable);
  const registered = new Set(fields.map(field => field.id));
  const missing = fields.flatMap(field => field.reads.filter(id => !registered.has(id)).map(id => [field.id, id]));
  expect(missing).toEqual([]);
  const done = new Set<string>();
  function visit(id: string, path: string[]) {
    if (done.has(id)) return;
    expect(path).not.toContain(id);
    const field = fieldOf(id);
    const canSample = (field: Field) => !!(field.sample || field.from);
    if (field.state === 'not in yet') expect(field.sample).toBeUndefined();
    else {
      expect(canSample(field), id).toBe(true);
      expect(field.unit && field.finest && field.cost && field.range).toBeTruthy();
      for (const k of field.reads) {
        expect(canSample(fieldOf(k)), k).toBe(true);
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

it('resolves the point temperature and the whole star temperature separately', () => {
  expect(fieldOf('star.temperature')).toMatchObject({ sample: expect.any(Function) });
  expect(fieldOf('star.surfaceTemperature')).toMatchObject({ from: expect.any(Function), reads: [], faces: ['stars'] });
});

it('registers world face dependencies as faces instead of field identifiers', () => {
  expect(fieldOf('planet.strangeChemistry')).toMatchObject({
    reads: [],
    faces: ['interior', 'climate', 'crust', 'waters', 'weather', 'ages', 'light'],
  });
  expect(fieldOf('ground.motion')).toMatchObject({ reads: [], faces: ['ground', 'weather', 'planet'] });
  expect(fieldOf('universe.firstLightTemperature')).toMatchObject({ reads: [] });
  expect(fieldOf('universe.comptonY')).toMatchObject({ reads: [], faces: ['web'] });
  expect(fieldOf('ground.reefCover')).toMatchObject({ reads: [], faces: ['waters', 'climate', 'ground', 'life', 'light', 'substances'] });
  expect(fieldOf('ground.rockWallRelief')).toMatchObject({ reads: [], faces: ['ground', 'crust', 'substances', 'climate', 'weather'] });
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
  const members = regionMembers(host.disc()!);
  expect(members.length).toBeGreaterThan(0);
  const ranks = [0, members.findIndex(({ c, s }) => c.key !== s.key)].filter(i => i >= 0);
  for (const i of ranks) {
    const { c, s } = members[i]!;
    const cloud = [c, ...c.others].find(part => part.key === s.key)!;
    const cloudStar = host.source.host({ ...host.address, star: [0, 2, 0, 0, i] }).star();
    expect(cloudStar?.elements).toBeDefined();
    expect(cloudStar?.elements).toEqual(cloud.elements);
  }
  expect(values.get('galaxy.ironOxygen3')).toBeGreaterThan(0);
  expect(values.get('planet.salt')).toBeGreaterThan(0);
  expect(values.get('planet.acid')).toBeGreaterThan(0);
  expect(values.get('planet.oxygen')).toBeGreaterThan(0);
  expect(values.get('ground.minerals')).toBeGreaterThan(0);
  const vapour = valueOf(fieldAnswer(host, 'planet.profile', { altitudeM: 5000 }));
  expect(vapour.value).toBeLessThan(values.get('planet.profile') as number);
  expect(fieldAnswer(host, 'planet.profile', { altitudeM: -1 })).toMatchObject({ ok: false, error: { message: expect.stringContaining('height') } });
  expect(values.get('ground.height')).toEqual(expect.any(Number));
  expect(values.get('ground.wet')).toEqual(expect.any(Number));
  expect(values.get('system.metals')).toBe(host.star()!.metals);
  expect(values.get('planet.core')).toBeGreaterThan(0);
  expect(values.get('planet.iron')).toEqual(expect.any(Number));
  expect(values.get('nebula.heat')).toBeGreaterThan(0);
  expect(values.get('galaxy.Na')).toBeGreaterThan(0);
  expect(values.get('nebula.mass')).toBeGreaterThan(0);
  const sum = (keys: string[]) => keys.reduce((n, k) => n + (values.get(k) as number), 0);
  // source: scene/crowd.ts includes the dim and dead at a mean half a solar mass.
  expect(.5 * (values.get('galaxy.starCount') as number) / (values.get('galaxy.stars') as number)).toBeCloseTo(1, 8);
  for (const scale of ['galaxy', 'star', 'planet', 'nebula']) {
    expect(sum(elements.map(el => scale + '.' + el)), scale).toBeCloseTo(1, 13);
  }
  expect(sum(layers.map(layer => 'planet.' + layer))).toBeCloseTo(1, 13);
  for (const el of elements) {
    expect(sum(layers.map(layer => 'planet.' + layer + el))).toBeCloseTo(values.get('planet.' + el) as number, 13);
    expect(sum(['solid', 'gas'].map(phase => 'system.' + phase + el))).toBeCloseTo(values.get('star.' + el) as number, 13);
  }
  expect(sum(['co2', 'o2', 'n2', 'ch4', 'h2', 'he', 'so2'].map(k => 'planet.' + k))).toBeCloseTo(1, 13);
  expect(sum(Array.from({ length: 8 }, (_, i) => 'ground.matter' + i))).toBeCloseTo(1, 13);
  const dry = host.system()!.bodies.filter(b => b.kind === 'dwarf' || b.kind === 'planet' && !b.air)
    .map(b => host.source.host({ ...host.address, body: b.id })).find(h => h.world()?.law);
  expect(dry).toBeDefined();
  const drySite = fieldSite(dry!, { dir: direction(0, .25, .25) });
  expect(readField(fieldOf('ground.craters'), drySite)).toBeGreaterThanOrEqual(0);
  expect(readField(fieldOf('ground.water'), drySite)).toBeNull();
  expect(readField(fieldOf('ground.matter6'), drySite)).toBeNull();
  const answer = valueOf(fieldAnswer(host, 'planet.gravity', {}));
  expect(JSON.parse(JSON.stringify(answer))).toEqual(answer);
  expect(answer.causes.map(c => c.value)).toEqual([host.body()!.mass, host.body()!.radius]);
});
