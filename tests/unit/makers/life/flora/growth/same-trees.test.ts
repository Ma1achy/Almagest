import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { grow, growing, type Skel } from '../../../../../../src/makers/life/flora/growth/grow';
import { TREES } from '../../../../../../src/makers/life/flora/trees/all';

const SEEDS = 130;
// source: OURS, by name, for the order of the table is that in which its files were loaded
const crowns = Object.values(TREES).filter(species => species.form === 'crown').sort((a, b) => a.name < b.name ? -1 : 1);
const placeOf = (seed: number) => ({ seed, age: 0.08 + 0.9 * (seed * 0.6180339 % 1), crowd: seed * 0.7548777 % 1, lean: seed % 3 ? 0 : 0.6, side: [0.8, 0.6, 0] as [number, number, number], ...seed % 5 === 0 && { storm: 0.7, dieback: 0.4 } });
const bytesOf = (K: Skel) => Buffer.concat([K.P.flat(), K.r, K.up, K.ord, K.dead.map(Number), K.at.flatMap(shoot => [shoot.node, shoot.kind, shoot.lit, ...shoot.m, ...shoot.tint])].map(list => Buffer.from(Float64Array.from(list).buffer)));

it('grows every tree as it always has, to the last bit', () => {
  const all = createHash('sha256');
  for (let seed = 0; seed < SEEDS; seed++) all.update(bytesOf(grow(crowns[seed % crowns.length]!, placeOf(seed))));
  expect(crowns.length).toBeGreaterThan(20);
  // source: the skeletons of c3bb5b8f1, the same trees as at fe7674454 (d0a21208 in the order of the table then), taken by name
  expect(all.digest('hex')).toBe('195298f8340587f82d339532c19d72240e7ae3f48ee6fa9583c26d8de27f449f');
});

it('grows two trees at the same time without one touching the other', () => {
  const pair = [3, 8].map(seed => ({ alone: bytesOf(grow(crowns[seed]!, placeOf(seed))), steps: growing(crowns[seed]!, placeOf(seed)), made: undefined as Skel | undefined }));
  while (pair.some(({ made }) => !made)) for (const tree of pair) if (!tree.made) { const step = tree.steps.next(); if (step.done) tree.made = step.value; }
  for (const { alone, made } of pair) expect(bytesOf(made!).equals(alone)).toBe(true);
});
