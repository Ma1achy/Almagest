import { expect, it, vi } from 'vitest';
import { validateWgsl } from '../../../helpers/native/validate';
import { shaderStats } from '../../../../../src/engine/render/matter/surface/shader';
import { groundDraws, programName } from '../../../../../src/engine/render/ground/draws';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { groundRows } from '../../../../../src/engine/render/matter/surface/ground';
import { FACETS, FACET_WORDS, HEADER, ROCK_AT, ROCK_WORDS, SHELL_AT, TILE_AT } from '../../../../../src/engine/render/matter/surface/soil';
import { groundPrograms } from './programs';

const stages = groundPrograms();

it('leaves the shader where a pixel is thrown away, since a processor would run on to its end', () => {
  for (const [name, code] of Object.entries(stages)) expect(code.replace(/discard;\s*return\b/g, ''), name + ': write { discard; return ...; }').not.toMatch(/\bdiscard;/);
});

it('bounds each pipeline and compiles only the requested geometry or shading law', () => {
  const report: Record<string, ReturnType<typeof shaderStats>> = {};
  for (const [name, code] of Object.entries(stages)) {
    validateWgsl(name, code);
    const stats = report[name] = shaderStats(code);
    // source: near grains budget in the landing compiler report, 2354 lines, and 82 to take a pixel to the place on its page that its ray met, read the wetness, stones, water and fine slope there and pass over from the soils of the page above.
    expect(stats.lines, name).toBeLessThanOrEqual(2436);
    expect(stats.branches, name).toBeLessThanOrEqual(468);
    expect(stats.loops, name).toBeLessThanOrEqual(30);
    const geometry = code.includes('fn groundGeometry(');
    expect(code.includes('fn groundContact('), name).toBe(geometry && !['ground-flat', 'ground-distant'].includes(name));
    // views/ground, what the readings of the page tell of its ground, without any light on matter
    const told = ['ground-readings', 'ground-shaded-by'].includes(name);
    expect(code.includes('fn lightMatter('), name).toBe(!geometry && !told && name !== 'ground-light');
    expect(code.includes('fn rock_boulders_eval('), name).toBe(name.startsWith('ground-stones-'));
    expect(code.includes('fn rock_columns_field_eval('), name).toBe(name === 'ground-columns');
    expect(code.includes('fn rock_crag_field_eval('), name).toBe(name === 'ground-crags');
    expect(code.includes('fn rock_blocks_field_eval('), name).toBe(name === 'ground-blocks');
    expect(code.includes('textureLoad(groundIdentity'), name).toBe(/^ground-(soil|law|part)-/.test(name) || ['ground-far-soil', 'ground-plain', 'ground-light', 'ground-readings', 'ground-shaded-by'].includes(name));
    if (geometry) expect(code).not.toContain('fn matter_sun(');
  }
  console.log('GROUND_STATS', JSON.stringify(report));
}, 30000);

it('keeps pending pages coarse independently and shares one shade across different solids', () => {
  const { soil } = new FlatScene();
  const names = ['dust', 'granite'];
  const rows = groundRows(names, { seed: 4, ageGyr: 3, gravity: 4, rainMm: 0, air: true });
  for (let i = 0; i < 5; i++) {
    const start = soil.next(), node = start + HEADER + FACETS * FACET_WORDS;
    soil.floats[node] = 1;
    if (i === 2) {
      soil.floats[node + 10] = .5;
      soil.floats[start + ROCK_AT + ROCK_WORDS - 2] = .25;
    }
  }
  const solids = new Map([[1, 'columns'], [2, 'blocks'], [3, 'crags']] as const);
  const batch = { firstPage: 0, pages: 5, vertices: 96, address: 'a', ranges: [], names, frame: 0 };
  const groups = [{ batch, index: 0, age: 0, rows, solids, sky: { radiusM: 1, scaleM: 0, angles: 0, lamps: [], occluders: [] } }];
  const tell = vi.fn();
  const plan = groundDraws(soil, groups, new Set(), program => program.stage === 'crags' ? undefined : programName(program), tell);
  expect(plan.far).toEqual([{ firstPage: 3, pages: 1, vertices: 96 }]);
  expect(plan.geometry.get('Ground flat'), 'a page still waiting is laid flat before it is shaded').toEqual(plan.far);
  expect([...plan.shading.keys()]).toEqual(['Ground soil shading grains']);
  expect(plan.geometry.get('Ground columns')).toEqual([{ firstPage: 1, pages: 1, vertices: 96 }]);
  expect(plan.geometry.get('Ground stones grains')).toEqual(plan.geometry.get('Ground blocks'));
  expect(plan.geometry.get('Ground relief grains')?.map(run => run.pages)).toEqual([2, 1]);
  const all = groundDraws(soil, groups, new Set(), programName, tell);
  expect(all.far).toEqual([]);
  expect(all.geometry.get('Ground crags')).toEqual(plan.far);
  expect(all.shading.get('Ground soil shading grains')).toEqual([{ firstPage: 0, pages: 5, vertices: 96 }]);
  expect(tell).not.toHaveBeenCalled();
});

it('draws a page by its mean light alone once every feature of its soils is smaller than a pixel', () => {
  const { soil } = new FlatScene(), names = ['lunar plain', 'highland'];
  const rows = groundRows(names, { seed: 9, ageGyr: 4, gravity: 1.6, rainMm: 0, air: false });
  for (const level of [16, 22]) {
    const start = soil.next();
    soil.floats[start + HEADER + FACETS * FACET_WORDS] = 1;
    soil.words[start + TILE_AT + 1] = level;
    soil.floats[start + SHELL_AT + 3] = 1.737e6;
  }
  const batch = { firstPage: 0, pages: 2, vertices: 96, address: 'a', ranges: [], names, frame: 0 };
  const groups = [{ batch, index: 0, age: 0, rows, sky: { radiusM: 1, scaleM: 0, angles: 0, lamps: [], occluders: [] } }];
  const plan = groundDraws(soil, groups, new Set(), programName, vi.fn());
  expect(plan.geometry.get('Ground distant')).toEqual([{ firstPage: 0, pages: 1, vertices: 96 }]);
  expect([...plan.bare], 'programs without materials bind no table of them').toEqual(['Ground distant']);
  expect(plan.shading.get('Ground distant soil')).toEqual([{ firstPage: 0, pages: 1, vertices: 96 }]);
  expect(plan.geometry.get('Ground relief grains')).toEqual([{ firstPage: 1, pages: 1, vertices: 96 }]);
  expect(plan.shading.get('Ground soil shading grains airless')).toEqual([{ firstPage: 1, pages: 1, vertices: 96 }]);
  const named = groups.map(group => ({ ...group, batch: { ...batch, law: { id: 'w-europa-ridges', radiusM: 1.561e6 } } }));
  const without = groundDraws(soil, named, new Set(), program => program.stage === 'law' ? undefined : programName(program), vi.fn());
  expect([...without.shading.keys()], 'a place whose law is not in keeps the light of its soils').toEqual(['Ground distant soil', 'Ground soil shading grains airless']);
  const asked = groundDraws(soil, named, new Set(), programName, vi.fn());
  expect([...asked.geometry.keys()]).toEqual(['Ground distant', 'Ground relief grains']);
  expect([...asked.shading.keys()]).toEqual(['Ground law w-europa-ridges 1561000 airless']);
});
