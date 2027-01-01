import { woodland } from './woodland';
import { valueOf } from '../../names/value';
import { elementMaps } from '../../../../tools/measure/universe/element-maps';
import { totalMass } from '../../../../src/universe/elements';
import { beforeAll, expect, it } from 'vitest';
import { sheet } from '../../../../src/makers/land/planet-sites/land/ground/relief';
import { figureRiseM } from '../../../../src/makers/land/planet-sites/land/ground/datum';
import { scales } from '../../../../src/search/field';
import { CELLS, direction, nodeAt, texelM } from '../../../../src/core/math/geometry/cube';
import { causeLevel } from '../../../../src/makers/land/planet-sites/living/ground/slope-warmth';
import { leftByDust } from '../../../../src/makers/cosmos/galaxy/physics/nebular/regions/leaks';
import { mpcOf } from '../../../../src/universe/catalogue/index';
import { SECOND } from '../../../../src/universe/time/clock';
import { TIDE, spacing } from '../../../../src/universe/address/field';
import { colourSamples } from '../../../../src/search/field/colours';
import { fieldAnswer, fieldOf, fields } from '../../../../src/search/fields';
import { fieldPage, type FieldPage, type FieldView } from '../../../../src/search/field/page';
import { serveSearch, type FromSearch } from '../../../../src/search/service';
import { writeFieldSheet } from '../../../../tools/measure/universe/field-sheet';

it('keeps zero, missing data, labels and powers of ten distinct', () => {
  const f = fieldOf('galaxy.HI'), p = valueOf(colourSamples(f, [null, 0, 1, 10, 100], [1, 100]));
  expect(p.rgba[3]).toBe(0);
  expect(p.rgba[7]).toBe(255);
  expect(p.key.map(k => k.value)).toEqual([0, ...Array.from({ length: 9 }, (_, i) => 10 ** (i / 4))]);
  expect([...p.rgba.slice(12, 16)]).toEqual(p.key[5]!.rgba);
  expect(colourSamples(f, [-1])).toMatchObject({ ok: false, error: { message: expect.stringContaining('positive') } });
  const petrova = valueOf(colourSamples(fieldOf('star-life.petrova'), [0, 1e20, 1e21]));
  expect(petrova.key.map(entry => entry.value).filter(value => value === 0 || value === 1e20 || value === 1e21)).toEqual([0, 1e20, 1e21]);
  const labels = valueOf(colourSamples(fieldOf('universe.shape'), ['wall', null, 'node']));
  expect(labels.labels[labels.values[0]!]).toBe('wall');
  expect(labels.labels[labels.values[2]!]).toBe('node');
});

it('returns the same shared nodes across detail, borders and independent worker handlers', async () => {
  const receive = () => {
    const replies: FromSearch[] = [];
    const run = serveSearch(m => replies.push(structuredClone(m)));
    return async (x: number, side: number) => {
      const view: FieldView = { side, centre: { webMpc: [x, 20, 20] }, halfMpc: 4, limits: [-10, 10] };
      await run({ do: 'field', id: side, request: { address: { seed: 1, ticks: '0' }, field: 'universe.initial', view } });
      const answer = replies.pop()!;
      expect(answer.error).toBeUndefined();
      return answer.page!;
    };
  };
  const a = receive(), b = receive(), left = await a(12, 5), right = await b(20, 5);
  const fine = await b(12, 9);
  expect(await b(12, 5)).toEqual(left);
  for (let j = 0; j < 5; j++) {
    expect(left.values[j * 5 + 4]).toBe(right.values[j * 5]);
    for (let i = 0; i < 5; i++) expect(left.values[j * 5 + i]).toBe(fine.values[2 * j * 9 + 2 * i]);
  }
});

function fixture() {
  const woodedWorld = woodland();
  const region = [...woodedWorld.regions()].find(([, region]) => (region.elements?.Fe ?? 0) > 0)?.[0];
  const host = woodedWorld.source.host({ ...woodedWorld.address, region });
  expect(host.body()?.make).toBe('sea');
  expect(host.regions().has(host.address.region!)).toBe(true);
  expect(host.regions().get(host.address.region!)!.elements!.Fe).toBeGreaterThan(0);
  expect(host.system()!.belts.some(b => b.id === host.address.belt)).toBe(true);
  const level = causeLevel(host.body()!.radius), step = 2 / (CELLS * 2 ** level);
  const wooded = [4, 2, 5, 0, 1, 3].flatMap(face => [.5, 0, -.5, .25, -.25, .75, -.75].flatMap(u => [.5, 0, -.5, .25, -.25, .75, -.75].map(v => ({ face, u: u + 8 * step, v: v + 8 * step }))))
    .find(({ face, u, v }) => {
      const at = { dir: direction(face, u, v), groundLevel: level };
      return Number(valueOf(fieldPage(host, 'things.trees', { side: 5, centre: { groundLevel: level }, pointer: at, face, u, v, halfFace: 2 * step })).pointer?.value) > .5;
    });
  if (!wooded) expect.fail('No woodland among 294 places of A1');
  const { face, u, v } = wooded;
  const radius = host.record()!.galaxy.discScale;
  const point = {
    webMpc: mpcOf(host.record()!.place), discKpc: [radius, 0, 0] as [number, number, number],
    systemM: host.where()!.get(host.body()!.id)!, dir: direction(face, u, v), groundLevel: level,
  };
  const pages = new Map<string, FieldPage[]>();
  function read(id: string) {
    const old = pages.get(id);
    if (old) return old[0]!;
    const field = fieldOf(id);
    const surface = field.shape === 'ground';
    const view: FieldView = {
      side: surface ? 5 : 13, halfKpc: radius * 4, halfMpc: 4 * spacing(TIDE), halfM: 2 * host.body()!.orbit!.a,
      centre: { webMpc: point.webMpc, groundLevel: level }, pointer: point, eye: { ...point, discKpc: [0, 0, 0] },
      ...surface && { face, u, v, halfFace: 2 * step },
    };
    const result = fieldPage(host, field.id, view);
    if (!result.ok) expect.fail(`${field.id}: ${result.error.message}`);
    const first = result.value, list = [first];
    if (first.pointer?.state === 'not in yet') expect(first.pointer.value).toBeNull();
    if (field.shape === 'disc' && field.sample) list.push(valueOf(fieldPage(host, field.id, { ...view, edge: true })));
    for (const p of list) {
      expect(p.values.every(Number.isFinite) && p.positions.every(Number.isFinite), field.id).toBe(true);
      expect(p.positions).toHaveLength(3 * p.values.length);
      expect(p.rgba).toHaveLength(4 * p.values.length);
      if (!field.sample) expect(p.key).toHaveLength(0);
      if (p.side) expect(p.values).toHaveLength(p.side ** 2);
      if (surface && p.pointer?.value != null) expect(p.labels.length ? p.labels[p.values[12]!] : p.values[12]).toBe(p.pointer.value);
    }
    pages.set(field.id, list);
    return first;
  }
  return { host, point, face, u, v, level, step, read, pages };
}
let sample: ReturnType<typeof fixture>;
beforeAll(() => { sample = fixture(); });

it.each(scales)('samples the %s fields into finite colour and position buffers', async scale => {
  const { read } = sample;
  for (const field of fields) if (field.scale === scale) {
    await new Promise<void>(resolve => setImmediate(resolve));
    const web = sample.host.source.sky.web, before = web.made;
    read(field.id);
    if (field.id === 'universe.pull0' || field.id === 'universe.shape') expect(web.made).toBe(before);
  }
});

it('checks the budgets, clock and terrain against their makers and exports the sample', () => {
  const { host, point, face, u, v, level, step, read, pages } = sample;
  const gas = host.disc()!.gas!, { profiles, rings } = gas.tables;
  for (const k of ['mHI', 'mH2'] as const) {
    expect(rings.reduce((sum, r) => sum + r[k], 0) / profiles.masses[k]).toBeCloseTo(1, 9);
  }
  expect(read('universe.density').pointer!.value).toBe(host.source.sky.densityAt(point.webMpc, host.source.growth));
  expect(read('universe.shape').labels.length).toBeGreaterThan(0);
  expect([...read('universe.halo').positions]).toEqual(point.webMpc);
  expect(read('galaxy.HI').eye!.value).toBeTypeOf('number');
  expect(read('planet.height').rgba[3]).toBe(0);
  expect(read('system.axis').geometry).toBe('line');
  expect(read('ground.matter0').key.length).toBeGreaterThan(0);
  expect(read('things.trees').key.length).toBeGreaterThan(0);
  expect(read('things.trees').pointer!.value).toBeGreaterThan(0);
  const photons = read('nebula.photons').values;
  for (let i = 0; i < photons.length; i++) {
    const total = read('nebula.absorbed').values[i]! + read('nebula.leaks').values[i]!;
    expect(total / leftByDust(photons[i]!)).toBeCloseTo(1, 13);
  }
  const t = (seconds: bigint) => {
    const h = host.source.host({ ...host.address, ticks: String(seconds * SECOND) });
    return ['x', 'y', 'z'].map(k => valueOf(fieldAnswer(h, 'system.' + k, {})).value as number);
  };
  const before = t(-1n), now = t(0n), after = t(1n);
  expect(after).not.toEqual(before);
  const delta = Math.hypot(...now.map((x, i) => after[i]! + before[i]! - 2 * x));
  expect(delta / host.body()!.orbit!.a).toBeLessThan(1e-8);
  const dir = direction(face, u, v);
  const height = (groundLevel: number) => valueOf(fieldAnswer(host, 'ground.height', { dir, groundLevel })).value as number;
  const { datum, radiusM } = host.world()!;
  for (const l of [level, level + 1]) {
    const n = CELLS / 2 * 2 ** l, x = Math.round((u + 1) * n), y = Math.round((v + 1) * n);
    const own = sheet(host.world()!, face, l, x, y, 1, 1);
    // source: the height of a place is told over the figure of its world; the sheet holds both, and the figure is all that lies between them
    expect(height(l)).toBeCloseTo(own.reliefM![0]!, 5);
    expect(own.h[0]! - own.reliefM![0]!).toBeCloseTo(figureRiseM(datum, radiusM, direction(face, nodeAt(l, x), nodeAt(l, y))), 5);
  }
  expect(Math.abs(height(level) - height(level + 1))).toBeLessThan(texelM(host.body()!.radius, level + 1));
  const fine = valueOf(fieldPage(host, 'ground.height', { side: 9, face, u, v, halfFace: 2 * step, centre: { groundLevel: level } }));
  for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) {
    expect(read('ground.height').values[j * 5 + i]).toBe(fine.values[j * 18 + i * 2]);
  }
  const proof = elementMaps(host, read('galaxy.ironOxygen'));
  expect(Math.max(...proof.ratio.massRatio)).toBeGreaterThan(Math.min(...proof.ratio.massRatio));
  expect(proof.discMap.planets.map(p => p.id)).toEqual(['A1', 'A2', 'A3']);
  expect(proof.discMap.frontsAu.soot).toBe(read('system.sootLine').pointer!.value);
  expect(proof.html).toContain('href="#system.sootLine"');
  expect(proof.html).toContain('Whole planet');
  const { core, mantle } = proof.inside;
  // source: A1 regression, terrestrial upper bounds from the task.
  expect(core.S / totalMass(core)).toBeLessThan(.03);
  expect(mantle.C / totalMass(mantle)).toBeLessThan(.001);
  expect(mantle.N / totalMass(mantle)).toBeLessThan(.0001);
  expect(host.mix()!.elements.C).toBeLessThan(.001);
  expect(proof.discMap.rings[0]!.temperatureK).toBeGreaterThan(1400);
  expect(proof.discMap.rings.at(-1)!.temperatureK).toBeLessThan(20);
  expect(Object.values(proof.inside).reduce((sum, part) => sum + totalMass(part), 0)).toBeCloseTo(1, 12);
  expect(JSON.parse(JSON.stringify(proof.maps))).toEqual(proof.maps);
  if (process.env.FIELD_SHEET === '1') {
    for (const field of fields) read(field.id);
    writeFieldSheet(pages, host);
  }
});
