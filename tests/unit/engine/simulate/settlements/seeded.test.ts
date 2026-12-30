import { placeParts } from '../../../../../src/universe/address/place-key';
import { it, expect } from 'vitest';
import { atPlace } from '../../../../../src/engine/run/fields/addressed';
import { settledWarmthFits } from '../../../../../src/makers/built/settlements/people';
import { celsiusToKelvin } from '../../../../../src/makers/built/settlements/units';
import { valueOf } from '../../../names/value';
import { settlementReaders } from './catalogue';

const livingSurvey = [12, '10/35/0/47/0>12/0/-1/-1/2>A3'] as const;

it.each([
  livingSurvey,
  [14, '10/-6/-17/16/0>12/0/-1/-1/16399>A1'],
] as const)('traces tool use on seed %i to the food web at the first survey', async (seed, address) => {
  const take = settlementReaders(seed, 1);
  const asked = { address, moment: 0n };
  const life = valueOf(await atPlace(take, 'life', asked));
  const evolution = life.evolution!;
  const origins = valueOf(evolution.toolUsers);
  expect(origins.length).toBeGreaterThan(0);
  for (const { since, evidence, speciesId } of origins) {
    expect(since).toBeGreaterThan(evolution.complexLifeSince!);
    expect(since).toBeLessThanOrEqual(asked.moment);
    const then = valueOf(await atPlace(take, 'life', { address, moment: evidence!.observed }));
    const species = valueOf(then.web(evidence!.spot)).species.find(s => s.record.id === speciesId);
    expect(species!.eatsGM2Yr).toBeGreaterThan(0);
    expect(species!.groupSize).toBeGreaterThan(1);
    expect(species!.record.parts.some(part => part.name === evidence!.grip)).toBe(true);
  }
  const result = await atPlace(take, 'native-peoples', asked);
  expect(result).toMatchObject({ ok: true });
  const native = valueOf(result);
  const first = origins.filter(o => settledWarmthFits(celsiusToKelvin(o.evidence!.meanWarmthC))).reduce((a, b) => a.since < b.since ? a : b);
  const born = valueOf(await atPlace(take, 'ages', { address, moment: first.since }));
  expect(born.body!.id).toBe(valueOf(placeParts(address)).body);
  const old = valueOf(await atPlace(take, 'life', { address, moment: first.since }));
  const habitat = valueOf(old.web(first.evidence!.spot));
  expect(valueOf(old.evolution!.toolUsers)).toContainEqual(first);
  expect(habitat.species.some(animal => animal.record.id === first.speciesId && animal.eatsGM2Yr > 0)).toBe(true);
  expect(native.originMoment).toBe(first.since);
  expect(native.lineage).toEqual(first);
});

it('leaves the tool survey off in the default universe', async () => {
  const [seed, address] = livingSurvey;
  const take = settlementReaders(seed, 0);
  const life = valueOf(await atPlace(take, 'life', { address, moment: 0n }));
  expect(life.evolution!.toolUsers).toMatchObject({ ok: false, error: { kind: 'off', face: 'native-peoples' } });
});
