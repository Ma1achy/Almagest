import { expect, it } from 'vitest';
import { mulberry32, mulberryWords } from '../../../../src/core/random/mulberry';
import { random } from '../../../../src/core/random/scene';
import { record } from '../../../../src/core/tape/record.dev';
import { Chance } from '../../../../src/observe/chance';

it('keeps the unsigned word, unit draw, and observation streams distinct', () => {
  // source: Tommy Ettinger, Mulberry32 reference generator, initial state zero.
  const words = [1144304738, 1416247, 958946056, 627933444, 2007157716];
  expect(words.map(mulberryWords(0))).toEqual(words);
  expect(words.map(mulberry32(0))).toEqual(words.map(word => word / 2 ** 32));
  const observation = new Chance(0);
  expect(observation.uniform()).toBe(0.7673576885135844);
});

it('only applies scene tape edits to the recorded draw', () => {
  const next = mulberry32(0);
  const scene = random(0);
  const { made } = record(() => [next(), scene(), scene()], new Map([['scene.random#0', 0.5]]));
  expect(made).toEqual([1144304738 / 2 ** 32, 0.5, 1416247 / 2 ** 32]);
});
