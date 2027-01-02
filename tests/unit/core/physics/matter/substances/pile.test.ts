import { expect, it } from 'vitest';
import { HAIRS, sentByHair, hairLight } from '../../../../../../src/core/physics/matter/substances/hair';
import { back } from '../../../../../../src/core/physics/matter/substances/leaves';
import { pile } from '../../../../../../src/core/physics/matter/substances/pile';

it('matches a deep slab and uses the same dry and wet losses for hair as for a pile', () => {
  for (const loss of [.001, .1, 1, 10]) expect(pile(1 + loss)).toBeCloseTo(back(1000, 1000 * loss), 12);
  for (const name of ['pale', 'red', 'dark'] as const) {
    const coat = hairLight(name);
    const [dark, red] = HAIRS[name];
    expect(coat.sent.slice(0, 8)).toEqual(coat.wavelengthUm.slice(0, 8).map(um => sentByHair(dark, red, um)));
    expect(coat.sent[14]).toBe(sentByHair(dark, red, 8, 9));
  }
});
