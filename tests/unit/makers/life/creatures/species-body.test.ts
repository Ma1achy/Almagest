import { expect, it } from 'vitest';
import { earthLandFaunaBases } from '../../../../../src/makers/life/biospheres/bases/land-fauna';
import type { PlaceSpecies } from '../../../../../src/makers/life/biospheres/web';
import { bodyOf, resolveWorldLimits, speciesFromWeb } from '../../../../../src/makers/life/creatures';
import type { HomeWorld } from '../../../../../src/makers/life/creatures/genome/species';
import { compileBody } from '../../../../../src/makers/shared/motion/record';
import { speciesMedia } from '../../../../../src/engine/simulate/creatures/habitat';

const HOME: HomeWorld = { seed: 77, gravityMS2: 8.1, airKgM3: 1.13, pressurePa: 1e5, oxygenShare: 0.21, starTempK: 5021, fluxWm2: 1945, tidallyLocked: false };
const horse = earthLandFaunaBases(9, 9.81).find(({ baseDesign }) => baseDesign.originalName === 'steppe horse')!;
const changed = { ...horse, id: 'changed horse', seed: 1864, baseDesign: { ...horse.baseDesign, source: 'earth-changed' as typeof horse.baseDesign.source, diverged: true } };
const inputOf = (record: typeof horse) => {
  const { media, habits } = speciesMedia(record);
  return speciesFromWeb({ record, variant: { massScale: 1, heightScale: 1 } } as PlaceSpecies, media, habits, resolveWorldLimits({ gravityMS2: HOME.gravityMS2 }), HOME);
};
const walker = (kg: number, more: Partial<typeof horse> = {}) => ({ ...horse, id: `walker ${kg}`, body: { ...horse.body, massKg: { ...horse.body.massKg, value: kg } }, baseDesign: { ...horse.baseDesign, source: 'generated' as typeof horse.baseDesign.source, originalName: 'nobody has drawn this' }, ...more });

it('leaves the animals of Earth and their changed kinds the body of their name', () => {
  for (const record of [horse, changed]) { const made = inputOf(record); expect(made.ok && made.value.design).toBeUndefined(); expect(made.ok && made.value.baseId).toBe('horse'); }
});

it.each([70, 540, 4000])('stands a walker of %d kg in the body nearest to it, at its own size on its own feet', kg => {
  const input = inputOf(walker(kg));
  if (!input.ok) expect.fail(input.error.kind);
  const { design, heightM } = input.value, size = Math.cbrt(kg / design!.referenceMassKg);
  expect(design!.id).toBe('horse');
  expect(heightM / design!.referenceHeightM).toBeCloseTo(size, 6);
  const hipM = (species: Parameters<typeof bodyOf>[0]) => { const made = bodyOf(species, { id: '1', seed: 3, ageShare: 0.6 }), compiled = made.ok ? compileBody(made.value) : made; return compiled.ok ? compiled.value.hipHeightM : expect.fail('no body'); };
  expect(hipM(input.value) / hipM({ ...input.value, massKg: design!.referenceMassKg, heightM: design!.referenceHeightM, lengthM: design!.referenceLengthM })).toBeCloseTo(size, 1);
});

it('draws no walker for whom no body is near: too small, too large, a hunter of that size, one with wings or six legs', () => {
  const wings = { name: 'wings', kind: 'locomotion', quantities: {}, tags: ['flying'] };
  const six = horse.parts.map(part => part.name === 'legs' ? { ...part, quantities: { ...part.quantities, count: { value: 6, unit: 'legs', range: [0, 12] as const } } } : part);
  for (const record of [walker(200, { parts: six }), walker(20), walker(5000), walker(400, { role: 'hunter' }), walker(200, { parts: [...horse.parts, wings] })]) expect(inputOf(record)).toMatchObject({ ok: false, error: { kind: 'no-body-near' } });
});
