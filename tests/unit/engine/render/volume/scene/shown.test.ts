import { expect, it } from 'vitest';
import { GalaxyMatters } from '../../../../../../src/engine/render/volume/scene/matters';
import { NONE } from '../../../../../../src/universe/common';
import { ARRIVES_S, isUnderWay, Passing } from '../../../../../../src/engine/run/level/passing';
import type { MatterQueue } from '../../../../../../src/engine/render/volume/scene/matters';

// source: volume/scene/opening.ts, so wide a galaxy has given its dot up by its size, and only the time of its map is left; the share goes by a smooth step, at most one and a half times as steep
const WIDE_PX = 1e3;

it('shows the matter of a galaxy only once it is there, over the one fade, and asks for frames until it is whole', async () => {
  let answer: (made: object) => void = () => {};
  const jobs = { request: () => new Promise(resolve => { answer = resolve; }), peek: () => undefined } as unknown as MatterQueue;
  const matters = new GalaxyMatters({ seed: 1, how: NONE }, () => {}, () => 0, jobs);
  matters.prepare('a', 0n, 20);
  for (let t = 0; t < 30; t++) expect(matters.ownShare('a', WIDE_PX, new Passing(t))).toBe(0);
  answer({ result: { ok: true, value: [{ side: 64 }] } });
  await new Promise(resolve => setTimeout(resolve));
  const shown: number[] = [], passing = new Passing(29);
  for (let i = 1; i <= 60; i++) { shown.push(matters.ownShare('a', WIDE_PX, passing.frame(29 + i / 60))); expect(isUnderWay(passing), `frame ${i}`).toBe(shown.at(-1)! < 1); }
  expect(shown[0]).toBeGreaterThan(0);
  expect(Math.max(...shown.map((x, i) => x - (shown[i - 1] ?? 0)))).toBeLessThan(1.5 / 60 / ARRIVES_S + 1e-9);
  const whole = shown.findIndex(x => x === 1);
  expect(whole).toBeGreaterThan(20);
  expect(whole).toBeLessThan(27);
  matters.prepare('a', 0n, 20);
  expect(matters.ownShare('a', WIDE_PX, undefined)).toBe(1);
});

it('keeps the coarse map of a galaxy until the finer one has passed in over it', async () => {
  const answers: ((made: object) => void)[] = [], jobs = { request: () => new Promise(resolve => { answers.push(resolve); }), peek: () => undefined } as unknown as MatterQueue;
  const matters = new GalaxyMatters({ seed: 1, how: NONE }, () => {}, () => 0, jobs), frame = { id: 'f', unitPc: 1 }, tree = {};
  const map = (side: number) => ({ side, peaks: new Float32Array(0), rows: new Float32Array(4), radius: 1, mixture: {}, lum: 1 });
  const settle = () => new Promise(resolve => setTimeout(resolve));
  const kept = matters.prepare('a', 0n, 20), older = () => kept.older?.map(({ side }) => side);
  answers.shift()!({ result: { ok: true, value: [map(64)] } });
  await settle();
  matters.shownOf('a', new Passing(0));
  matters.shownOf('a', undefined);
  expect(older()).toBeUndefined();
  kept.roots = { ok: true, value: { frames: [{ ...frame, parent: frame }], tree } } as unknown as typeof kept.roots;
  Reflect.get(matters, 'ask').call(matters, 'a', kept, 256, false);
  answers.shift()!({ result: { ok: true, value: [map(256)] } });
  await settle();
  expect(older()).toEqual([64]);
  expect(kept.parts[0]!.side).toBe(256);
  const shown = Array.from({ length: 40 }, (_, i) => { const x = matters.shownOf('a', new Passing(1 + i / 60)); return [x, older()?.[0]] as const; });
  for (const [x, side] of shown) expect(side).toBe(x < 1 ? 64 : undefined);
  expect(shown.at(-1)![0]).toBe(1);
});
