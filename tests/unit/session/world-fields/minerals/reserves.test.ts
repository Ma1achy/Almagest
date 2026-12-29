import { expect, it } from 'vitest';
import { mineralGround } from '../../../../../src/makers/land/minerals/availability';
import type { OreSummary } from '../../../../../src/makers/land/minerals/soil-ores';

const ores: OreSummary = {
  primaryKind: 'iron-oxide', gradeShare: 0.2,
  deposits: [
    { kind: 'iron-oxide', mineral: 'magnetite', gradeShare: 0.2, why: 'Iron oxides in a convergent belt' },
    { kind: 'evaporite-salt', mineral: 'halite', gradeShare: 0.1, why: 'Salt left by evaporating water' },
  ],
};
const rock = { why: 'Weathered rock', properties: { densityKgM3: 2500, porosity: 0 }, traces: { U: 0 }, soil: { fertility: 0.6 }, ores };

it('keeps in-place mass fixed when depth and grade change what a craft reaches', () => {
  const shallow = mineralGround(rock, 400, 30, true, 2, { maxDepthM: 0.5, minGradeShare: 0.15 });
  const deep = mineralGround(rock, 400, 30, true, 2, { maxDepthM: 3, minGradeShare: 0.05 });
  if (!shallow.ok) expect.fail(shallow.error.kind);
  if (!deep.ok) expect.fail(deep.error.kind);
  expect(shallow.value.ores.map(ore => [ore.kilograms, ore.reachableKg])).toEqual([[400_000, 100_000], [200_000, 0]]);
  expect(deep.value.ores.map(ore => [ore.kilograms, ore.reachableKg])).toEqual([[400_000, 400_000], [200_000, 200_000]]);
  expect(shallow.value.ores[1]!.why).toMatch(/evaporating water/);
});

it('counts the mineral grains in a weathered column without counting the pore volume', () => {
  const porous = { ...rock, properties: { ...rock.properties, porosity: 0.25 } };
  const found = mineralGround(porous, 400, 10, true, 2, { maxDepthM: 2, minGradeShare: 0 });
  if (!found.ok) expect.fail(found.error.kind);
  expect(found.value.ores.map(ore => ore.kilograms)).toEqual([300_000, 150_000]);
});

it('distinguishes shallow soil and submerged ground from deeper usable soil', () => {
  const craft = { maxDepthM: 0, minGradeShare: 0 };
  const thin = mineralGround(rock, 400, 10, true, 0.15, craft);
  const sea = mineralGround(rock, 400, -10, false, 1, craft);
  expect(thin).toMatchObject({ ok: true, value: { soilDepthM: 0.15, arableEquivalentM2: 120 } });
  expect(sea).toMatchObject({ ok: true, value: { landM2: 0, arableEquivalentM2: 0, ores: [] } });
  expect(mineralGround(rock, 400, 10, true, 0.15, { ...craft, maxDepthM: -1 }))
    .toMatchObject({ ok: false, error: { kind: 'outside-law' } });
});
