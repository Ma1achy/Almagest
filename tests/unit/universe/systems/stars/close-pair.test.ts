import { expect, it } from 'vitest';
import { keptStart } from '../../../../../src/kinds/cosmos/star/close/inspect';
import { blackAfterGyr, DRAPER_K, whiteDwarf } from '../../../../../src/universe/systems/stars/cooling';
import { closePair, type PairNow } from '../../../../../src/universe/systems/stars/close-pair';
import { CLOSE_PAIRS, type ClosePairName } from '../../../../../src/universe/systems/stars/kept-close';

function made(name: ClosePairName) {
  const pair = closePair(keptStart(CLOSE_PAIRS[name]));
  if (!pair.ok) throw Error(pair.error.says);
  return pair.value;
}
const mass = (now: PairNow) => now.massesKg.reduce((a, b) => a + b, 0);

it('takes one pair from two stars to one, by date and without a step in its distance', () => {
  const pair = made('contact-pair'), { fillsGyr, contactGyr, oneGyr } = pair.dates;
  expect(fillsGyr! < contactGyr! && contactGyr! < oneGyr!).toBe(true);
  expect(pair.at(CLOSE_PAIRS['contact-pair'].ageGyr).stage).toBe('two stars');
  expect(pair.at((fillsGyr! + contactGyr!) / 2).stage).toBe('one fills its lobe');
  const shared = pair.at((contactGyr! + oneGyr!) / 2);
  expect(shared.stage).toBe('in contact');
  expect(shared.surfaces[0]!.temperatureK).toBe(shared.surfaces[1]!.temperatureK);
  expect(pair.at(oneGyr! + 1)).toMatchObject({ stage: 'one star', massesKg: [expect.any(Number)] });
  expect(mass(pair.at(oneGyr! + 1))).toBeCloseTo(mass(pair.at(5)), -20);
  let last = pair.at(4).separationM;
  for (let i = 1; i < 2000; i++) {
    const now = pair.at(4 + (oneGyr! - 4) * i / 2000);
    expect(now.separationM).toBeLessThanOrEqual(last);
    expect(last - now.separationM).toBeLessThan(.05 * last + 1);
    last = now.separationM;
  }
  expect(shared.periodS).toBeLessThan(86400);
});

it('wraps a companion in the giant envelope, then lifts it or merges', () => {
  for (const [name, ends] of [['envelope-pair', 'two stars'], ['envelope-merger', 'one star']] as const) {
    const pair = made(name), from = pair.dates.envelopeGyr!;
    expect(pair.ends).toBe(ends);
    expect(pair.at(from - 1e-6).stage).toBe('two stars');
    const inside = pair.at(from + 1e-10);
    expect(inside.stage).toBe('one shared envelope');
    const times = Array.from({ length: 1000 }, (_, i) => pair.at(from + i * 1e-11)).filter(now => now.stage === 'one shared envelope');
    expect(times.some(now => now.envelope!.radiusM > now.separationM)).toBe(true);
    const after = pair.at(from + .001);
    expect(after.stage).toBe(ends);
    expect(after.separationM).toBeLessThan(inside.separationM);
  }
});

it('refuses two stars that overlap', () => {
  const start = keptStart(CLOSE_PAIRS['contact-pair']);
  expect(closePair({ ...start, separationM: 1 })).toMatchObject({ ok: false, error: { kind: 'not-a-pair' } });
});

it('cools a white dwarf to a black dwarf only in the far future', () => {
  expect(whiteDwarf(.6, 13.8).black).toBe(false);
  const when = blackAfterGyr(.6);
  expect(when).toBeGreaterThan(100);
  expect(whiteDwarf(.6, when * 1.01).black).toBe(true);
  expect(whiteDwarf(.6, when * .99).temperatureK).toBeGreaterThan(DRAPER_K);
  expect(whiteDwarf(.6, 1e6).temperatureK).toBeGreaterThan(0);
});
