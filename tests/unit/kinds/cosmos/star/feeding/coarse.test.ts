import { expect, it, vi } from 'vitest';
import type { Sphere } from '../../../../../../src/engine/simulate/worlds/scene';
import { FLOW_TEXELS, makeFlow } from '../../../../../../src/kinds/cosmos/star/feeding/flow';
import { pairOf } from '../../../../../../src/kinds/cosmos/star/feeding/pair';
import { makeStar, SKIN, WARM } from '../../../../../../src/kinds/cosmos/star/feeding/star';
import { StarTableCache } from '../../../../../../src/kinds/cosmos/star/picture/cache';
import { feedsOf, pairSystem } from '../../../../../../src/universe/systems/stars/feeding/record';

const { bodies: [eater, giver] } = pairSystem({ seed: 1, mass: 1, age: 5, metals: 0, compact: 'dwarf-nova' }), feeds = feedsOf(eater!, giver!, giver!.day, 1, 0);

it('asks for the coarse maps of a fed star first, shows them while the fine ones are made, and then the fine ones', async () => {
  const asked: string[] = [], answers: ((made: object) => void)[] = [];
  const request = (_: unknown, job: string, { small }: { small?: true }) => new Promise(done => { asked.push(`${job} ${small ? 'coarse' : 'fine'}`); answers.push(done); });
  const cache = new StarTableCache((() => ({ request })) as unknown as ConstructorParameters<typeof StarTableCache>[0]), sphere = { eats: { giver: 'B', feeds, seed: 1 } } as unknown as Sphere;
  const shown = () => cache.feedingFor(sphere, false), made = (name: string) => ({ skin: new Float32Array(1), warm: new Float32Array(1), flow: new Float32Array(1), name });
  expect(shown()).toBeUndefined();
  expect(shown()).toBeUndefined();
  expect(asked).toEqual(['feeding-star coarse', 'feeding-flow coarse']);
  answers[0]!(made('coarse star')); answers[1]!(made('coarse flow'));
  await vi.waitFor(() => { expect(shown()).toMatchObject({ star: { name: 'coarse star' }, flow: { name: 'coarse flow' } }); });
  expect(asked.slice(2)).toEqual(['feeding-star fine', 'feeding-flow fine']);
  answers[2]!(made('fine star')); answers[3]!(made('fine flow'));
  await vi.waitFor(() => { expect(shown()).toMatchObject({ star: { name: 'fine star' }, flow: { name: 'fine flow' } }); });
  expect(asked).toHaveLength(4);
});

it('makes the coarse maps in the size of the fine ones, and the coarse star lit and dark where the fine one is', () => {
  const { ask } = pairOf(feeds, 1), fine = makeStar(ask), coarse = makeStar({ ...ask, small: true });
  expect([coarse.skin.length, coarse.warm.length]).toEqual([SKIN.rows * SKIN.cells, WARM.rows * WARM.cells]);
  const mean = (map: Float32Array) => map.reduce((sum, x) => sum + x, 0) / map.length, a = mean(fine.warm), b = mean(coarse.warm);
  let both = 0, one = 0, other = 0;
  for (let i = 0; i < fine.warm.length; i++) { const x = fine.warm[i]! - a, y = coarse.warm[i]! - b; both += x * y; one += x * x; other += y * y; }
  expect(b / a).toBeGreaterThan(.95);
  expect(b / a).toBeLessThan(1.05);
  expect(both / Math.sqrt(one * other)).toBeGreaterThan(.97);
}, 120_000);

it('makes a coarse gas that fills the whole table, with mean 0 and spread 1', () => {
  const { flow } = makeFlow({ seed: 1, small: true });
  expect(flow.length).toBe(4 * FLOW_TEXELS);
  const bytes = Array.from({ length: 2000 }, (_, i) => flow[4 * Math.floor(i * FLOW_TEXELS / 2000)]! % 256).map(byte => (byte - 112) / 28), mean = bytes.reduce((sum, x) => sum + x, 0) / bytes.length;
  expect(Math.abs(mean)).toBeLessThan(.15);
  expect(Math.sqrt(bytes.reduce((sum, x) => sum + (x - mean) ** 2, 0) / bytes.length)).toBeCloseTo(1, 0);
}, 120_000);
