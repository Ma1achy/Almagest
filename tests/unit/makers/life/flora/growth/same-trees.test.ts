import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { grow, growing, type Skel } from '../../../../../../src/makers/life/flora/growth/grow';
import { TREES } from '../../../../../../src/makers/life/flora/trees/all';

const SEEDS = 130;
const crowns = Object.values(TREES).filter(species => species.form === 'crown');
const placeOf = (seed: number) => ({ seed, age: 0.08 + 0.9 * (seed * 0.6180339 % 1), crowd: seed * 0.7548777 % 1, lean: seed % 3 ? 0 : 0.6, side: [0.8, 0.6, 0] as [number, number, number], ...seed % 5 === 0 && { storm: 0.7, dieback: 0.4 } });
const bytesOf = (K: Skel) => Buffer.concat([K.P.flat(), K.r, K.up, K.ord, K.dead.map(Number), K.at.flatMap(shoot => [shoot.node, shoot.kind, shoot.lit, ...shoot.m, ...shoot.tint])].map(list => Buffer.from(Float64Array.from(list).buffer)));

it('grows every tree as it always has, to the last bit', () => {
  const all = createHash('sha256');
  for (let seed = 0; seed < SEEDS; seed++) all.update(bytesOf(grow(crowns[seed % crowns.length]!, placeOf(seed))));
  expect(crowns.length).toBeGreaterThan(20);
  // source: the skeletons of fe7674454, before colonising kept its places in arrays
  expect(all.digest('hex')).toBe('d0a212083e5eb4eef41f8780ef4bffcf7d08d008dad1ce38065a4561d9201a08');
});

it('grows two trees at the same time without one touching the other', () => {
  const pair = [3, 8].map(seed => ({ alone: bytesOf(grow(crowns[seed]!, placeOf(seed))), steps: growing(crowns[seed]!, placeOf(seed)), made: undefined as Skel | undefined }));
  while (pair.some(({ made }) => !made)) for (const tree of pair) if (!tree.made) { const step = tree.steps.next(); if (step.done) tree.made = step.value; }
  for (const { alone, made } of pair) expect(bytesOf(made!).equals(alone)).toBe(true);
});
