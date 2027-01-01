import { expect, it } from 'vitest';
import { EJECTION, grown, ropeNear, ropeSteps, ropeThreads, type RopeAsk } from '../../../../../src/kinds/cosmos/star/corona/white';
import { StarTableCache } from '../../../../../src/kinds/cosmos/star/picture/cache';

const eye: [number, number, number] = [0, 0, 40], ask = ropeNear(EJECTION, eye);

it('asks for the threads once, shows none until they come, and keeps the last while the next are made', async () => {
  const asked: RopeAsk[] = [], answers: ((points: Float32Array<ArrayBuffer>) => void)[] = [];
  const work = { request: (_: unknown, job: string, input: RopeAsk) => { expect(job).toBe('rope'); asked.push(input); return new Promise(done => { answers.push(points => done({ points })); }); } };
  const cache = new StarTableCache((() => work) as unknown as ConstructorParameters<typeof StarTableCache>[0]), first = new Float32Array(8), settled = () => new Promise<void>(done => { cache.onReady(done); });
  expect(cache.ropeFor('g>s>sol', ask, false)).toBeUndefined();
  expect(cache.ropeFor('g>s>sol', ask, false)).toBeUndefined();
  expect(asked).toHaveLength(1);
  const woken = settled(); answers[0]!(first); await woken;
  expect(cache.ropeFor('g>s>sol', ask, false)).toBe(first);
  const later = ropeNear(grown(EJECTION, EJECTION.nose * 1.1), eye);
  expect(cache.ropeFor('g>s>sol', later, false)).toBe(first);
  expect(asked).toHaveLength(2);
  expect(cache.ropeFor('g>s>sol', ropeNear({ ...EJECTION, seed: EJECTION.seed + 1 }, eye), false)).toBeUndefined();
});

it('asks for the same threads while nose and eye stay near, and for others when they have moved on', () => {
  const key = (nose: number, z: number) => JSON.stringify(ropeNear(grown(EJECTION, nose), [0, 0, z]));
  expect(key(7.6, 40)).toBe(key(7.601, 40.01));
  expect(key(7.6, 40)).not.toBe(key(7.9, 40));
  expect(key(7.6, 40)).not.toBe(key(7.6, 44));
});

it('makes the same threads in pieces as in one go', () => {
  const steps = ropeSteps(EJECTION, eye, 12); let pieces = 0, next = steps.next();
  while (!next.done) { pieces++; next = steps.next(); }
  expect(pieces).toBeGreaterThanOrEqual(12);
  expect(next.value).toEqual(ropeThreads(EJECTION, eye, 12));
});
