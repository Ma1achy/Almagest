import { expect, it } from 'vitest';
import { GalaxyMatters } from '../../../../../../src/engine/render/volume/scene/matters';
import { NONE } from '../../../../../../src/universe/common';
import { ARRIVES_S } from '../../../../../../src/engine/run/level/passing';
import type { MatterQueue } from '../../../../../../src/engine/render/volume/scene/matters';

it('shows the matter of a galaxy only once it is there, over the one fade, and asks for frames until it is whole', async () => {
  let answer: (made: object) => void = () => {}, wakes = 0;
  const jobs = { request: () => new Promise(resolve => { answer = resolve; }), peek: () => undefined } as unknown as MatterQueue;
  const matters = new GalaxyMatters({ seed: 1, how: NONE }, () => { wakes++; }, () => 0, jobs);
  matters.prepare('a', 0n, 20);
  for (let t = 0; t < 30; t++) expect(matters.shownOf('a', t)).toBe(0);
  answer({ result: { ok: true, value: [{ side: 64 }] } });
  await new Promise(resolve => setTimeout(resolve));
  const shown: number[] = [], before = wakes;
  for (let i = 1; i <= 60; i++) shown.push(matters.shownOf('a', 29 + i / 60));
  expect(shown[0]).toBeGreaterThan(0);
  expect(Math.max(...shown.map((x, i) => x - (shown[i - 1] ?? 0)))).toBeLessThan(1 / 60 / ARRIVES_S + 1e-9);
  const whole = shown.findIndex(x => x === 1);
  expect(whole).toBeGreaterThan(20);
  expect(whole).toBeLessThan(27);
  expect(wakes - before).toBe(whole);
  matters.prepare('a', 0n, 20);
  expect(matters.shownOf('a', undefined)).toBe(1);
});
