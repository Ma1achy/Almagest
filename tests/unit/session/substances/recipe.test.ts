import { expect, it } from 'vitest';
import type { Bands } from '../../../../src/core/physics/light/emission/bands';
import { stuffById } from '../../../../src/core/physics/matter/substances/face';
import { KINDS } from '../../../../src/engine/simulate/matter/kinds';
import { solidOf } from '../../../../src/engine/simulate/matter/surface/solid';
import { packMaterial } from '../../../../src/engine/render/matter/row';
import { MatterTable } from '../../../../src/engine/render/matter/table';
import { listed } from '../../../../src/makers/shared/sound/events';
import { facesFor } from '../../../../src/session/plug/faces';
import substances from '../../../../src/session/substances/plug';
import { commonIn } from '../../../../src/universe/common';
import { heard, sure } from '../../engine/sound/ask';
import { materialProbe } from '../../engine/render/matter/probe';

const address = 'two-suns';
const moment = 0n;
const seed = 7;
const how = commonIn({});
const take = facesFor([substances], { seed, how })(substances);
const names = ['granite', 'brushed aluminium'] as const;
const bands: Bands = { channels: [[[.65, 1]], [[.55, 1]], [[.45, 1]]], z: 0 };

it('keeps the same acoustic body when all grain weights are scaled together', () => {
  const asphalt = KINDS.asphalt();
  const scaled = { ...asphalt, share: [4, 4, 0, 0] as const };
  expect(packMaterial(scaled)).toEqual(packMaterial(asphalt));
  const body = solidOf(asphalt);
  expect(solidOf(scaled)).toEqual(body);
  expect(solidOf({ ...scaled, share: [4, 4, 0, 4] })).toEqual(body);
});

it('opens the one table through its face and accounts for unsupported conditions', async () => {
  const face = sure(await take('substances'));
  const table = sure(await face.of({ address, moment }));
  expect(table.stuff({ id: 'steel' })).toEqual(stuffById('steel'));
  expect(table.stuff({ id: 'steel', temperatureK: 1400 })).toMatchObject({ ok: false, error: { kind: 'part-not-in-yet' } });
  expect(table.stuff({ id: 'missing' })).toMatchObject({ ok: false, error: { kind: 'nothing-there', address } });
  expect(table.material('toString')).toMatchObject({ ok: false, error: { kind: 'nothing-there', address } });
  for (const name of names) {
    const recipe = sure(table.material(name));
    expect(recipe.seed).toBe(seed);
    expect(await substances.verbs[0]!.answer({ args: ['recipe', name], flags: {}, seed, how, address, moment, take }))
      .toMatchObject({ ok: true, value: { recipe, sound: solidOf(recipe) } });
  }
});

it('lights and knocks the same stone and metal recipes at two footprints', async () => {
  const table = sure(await sure(await take('substances')).of({ address, moment }));
  const recipes = names.map(name => sure(table.material(name)));
  const packed = new MatterTable();
  const given = Float32Array.from(recipes.flatMap(recipe => {
    const row = packed.add(recipe);
    return [0.0001, 1].flatMap(cellM => [0.017, 0.029, cellM, row]);
  }));
  const probe = materialProbe(8, `
    let g = given[i];
    let up = vec3f(0.0, 0.0, 1.0);
    let m = mat_at(u32(g.w), vec3f(g.xy, 0.0), up, g.z, Cause(0.0, 0.5, 1.0, 0.0));
    let skin = matter_skin(m);
    let light = matter_sun(skin, up, 0.0, up);
    out[o] = m.n.x; out[o + 1u] = m.n.y;
    out[o + 2u] = m.rough; out[o + 3u] = m.open;
    out[o + 4u] = m.shade; out[o + 5u] = skin.mirror.y;
    out[o + 6u] = light.y; out[o + 7u] = m.thick_m;
  `);
  const readings = probe(packed.words(bands), given, given.length / 4);
  expect([...readings].every(Number.isFinite)).toBe(true);
  for (const offset of [0, 16]) {
    const near = readings.subarray(offset, offset + 8), far = readings.subarray(offset + 8, offset + 16);
    expect(Math.hypot(near[0]!, near[1]!)).toBeGreaterThan(Math.hypot(far[0]!, far[1]!));
    expect(far[2]).toBeGreaterThan(near[2]!);
    expect(near[6]).toBeGreaterThan(0);
    expect(far[6]).toBeGreaterThan(0);
  }
  expect(readings[21]).toBeGreaterThan(readings[5]!);
  expect(readings[29]).toBeGreaterThan(readings[13]!);
  const events = listed([{ at: moment, kind: 'strike', energyOverMean: 1, seed }]);
  const [stone, metal] = recipes.map(plate => heard('stone-knock', { stuffs: { plate, hammer: 'steel' }, events }));
  expect(stone!.some(sample => sample !== 0)).toBe(true);
  expect(metal!.some(sample => sample !== 0)).toBe(true);
  expect(stone).not.toEqual(metal);
});

it('offers the same mineral sections in the seeded face, the shore sheet and sound', async () => {
  const table = sure(await sure(await take('substances')).of({ address, moment }));
  for (const rock of ['gneiss','flint','granite','slate','quartz','basalt','sandstone','limestone']) {
    const parent = sure(table.material(rock));
    const loose = sure(table.material(rock + ' shingle'));
    expect(loose.parent).toEqual(parent);
    expect(loose.seed).toBe(seed);
    expect(parent.seed).toBe(seed);
    const body = solidOf(loose);
    expect(body.looseShare).toBe(1);
    expect(body.youngPa).toBeGreaterThan(0);
    expect(await substances.verbs[0]!.answer({ args: ['recipe', rock + ' shingle'], flags: {}, seed, how, address, moment, take }))
      .toMatchObject({ ok:true, value: { sound: body, sections: [{ design: rock }] } });
  }
  for (const name of ['salt on shingle','silt on shingle','moss on shingle','lichen on shingle','kaolin clay']) {
    expect(table.material(name)).toMatchObject({ ok: true, value: { seed } });
  }
});

it('reports the dimensions sent to the shader for a loose matrix, its growth and each parent rock', async () => {
  const read = (name: string) => substances.verbs[0]!.answer({ args: ['recipe',name], flags: {}, seed, how, address, moment, take });
  expect.soft(await read('seabed sand')).toMatchObject({ ok: true, value: {
    structure: { grainM: .00035, shellM: .012 },
  } });
  expect.soft(await read('lichen on shingle')).toMatchObject({ ok: true, value: {
    structure: { grainM: .00035, filmGrainM: .0003 },
  } });
  expect.soft(await read('granite shingle')).toMatchObject({ ok: true, value: {
    sections: [{ structure: { grainM: KINDS.granite().piece.length }, parameters: { 'fine crystal size m': KINDS.granite().own[7] } }],
  } });
});
