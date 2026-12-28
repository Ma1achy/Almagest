import { it, expect } from 'vitest';
import { Dice } from '../../../../src/core/random/dice';
import { Generator } from '../../../../src/kinds/life/microscopic/numpy';
import { PcgGenerator } from '../../../../src/makers/life/star-life/random';
import gold from '../../kinds/life/microscopic/numpy.json';

it('matches the NumPy strips for the first six seed 4 normal draws', () => {
  for (const gen of [new Generator(4), new PcgGenerator(4)]) {
    for (const expected of gold.gauss.slice(0, 6)) expect(gen.gauss()).toBeCloseTo(expected, 14);
  }
});

it('uses every entropy word and preserves the spare integer across a real draw', () => {
  const seed = [9, 7, 5, 3, 1];
  const pcg = new PcgGenerator(seed), dice = new Dice(...seed);
  for (let i = 0; i < 100; i++) {
    expect(pcg.integer(257)).toBe(dice.below(257));
    expect(pcg.random()).toBe(dice.one());
    expect(pcg.gauss()).toBe(dice.normal());
  }
});
