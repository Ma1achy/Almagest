import { expect, it } from 'vitest';
import { Arrival, GivingWay } from '../../../../../src/engine/run/level/gives-way';
import { ARRIVES_S, Passing } from '../../../../../src/engine/run/level/passing';

const FRAME_S = 1 / 60, MOST = FRAME_S / ARRIVES_S + 1e-9, wood = { key: 'wood' };
it('lets what stands for a thing go only when that thing is there, as fast as it comes, and takes it back if it is lost', () => {
  const ways = new GivingWay(), seen: number[] = [];
  let nowS = 0;
  const look = (near: boolean, items = [wood]) => {
    ways.step(items, (_, side) => side === 'far' || near, new Passing(nowS));
    nowS += FRAME_S;
    seen.push(ways.of('wood')[0]);
    expect(ways.of('wood')[1]).toBe(1);
    return seen.at(-1)!;
  };
  for (let i = 0; i < 300; i++) expect(look(false)).toBe(0);
  expect(ways.moving).toBe(false);
  for (let i = 0; i < 60; i++) look(true);
  expect(seen.at(-1)).toBe(1);
  for (let i = 0; i < 10; i++) look(false);
  expect(seen.at(-1)).toBeLessThan(1);
  expect(ways.moving).toBe(true);
  for (let i = 1; i < seen.length; i++) expect(Math.abs(seen[i]! - seen[i - 1]!)).toBeLessThanOrEqual(MOST);
});

it('begins as things stand when it is first seen, and leaves what is on its way out as it was', () => {
  const ways = new GivingWay();
  ways.step([wood], () => true, new Passing(0));
  expect(ways.of('wood')).toEqual([1, 1]);
  const late = new GivingWay();
  late.step([wood], () => false, new Passing(0));
  expect(late.of('wood')).toEqual([0, 0]);
  late.step([wood], () => true, new Passing(1), () => false);
  expect(late.of('wood')).toEqual([0, 0]);
});

it('lets stand at once what is ready when it is first asked for, and passes in what comes later', () => {
  const ready = new Arrival(), late = new Arrival();
  expect(ready.step(true, new Passing(5))).toBe(1);
  expect(late.step(false, new Passing(5))).toBe(0);
  const first = late.step(true, new Passing(5 + 1 / 60));
  expect(first).toBeGreaterThan(0);
  expect(first).toBeLessThan(.1);
  expect(late.step(true, new Passing(5.1))).toBeGreaterThan(first);
  expect(late.step(true, undefined)).toBe(1);
});
