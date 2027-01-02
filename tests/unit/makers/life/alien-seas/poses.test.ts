import { expect, it } from 'vitest';
import { seaLife, type SeaPlace } from '../../../../../src/makers/life/alien-seas/core';
import old from './poses.reference.json';

// source: cloud/alien-seas-2 289eefe, at error 1 px
const near = (a: number, b: number, by: number, what: string) => expect(Math.abs(a - b) / Math.max(1, Math.abs(b)), `${what}: ${a}, old ${b}`).toBeLessThan(by);
it.each(Object.entries(old))('poses and colours in three bands of %s are as the old program set them out', (name, was) => {
  const life = seaLife(name as SeaPlace, 1);
  expect([life.copies.length, life.embers.length, life.meshes.length, life.hides.length]).toEqual(was.counts);
  was.colour.forEach((v, k) => near(life.hides.reduce((s, h) => s + (k < 3 ? h.a : h.b)[k % 3]!, 0), v, 1e-4, `colour ${k}`));
  was.pose.forEach((v, k) => expect(Math.abs(life.copies.reduce((s, c) => s + c.m[k]!, 0) - v), `pose sum ${k}`).toBeLessThan(5e-5 * life.copies.length + 1e-5 * Math.abs(v)));
  was.points.forEach((p, s) => {
    const at = Math.floor((2 * s + 1) * life.copies.length / (2 * was.points.length));
    p.forEach((v, k) => near(life.copies[at]!.m[k]!, v, 1e-3, `copy ${at} entry ${k}`));
  });
}, 900_000);
