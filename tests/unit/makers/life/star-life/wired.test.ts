import { expect, it } from 'vitest';
import { systemOf } from '../../../../../src/engine/run/worlds/work';
import { BareSession } from '../../../../../src/session/index';
import { askBare } from '../../../../../src/ui/agent/serve.dev';

const spec = (seed: number) => ({ seed, mass: 1, age: 4.6, metals: 0 });
const sessionAt = (seed: number | null, imagined = 1): BareSession => Object.assign(Object.create(BareSession.prototype), { clock: { now: 0n }, destination: { seed: 0 }, saveOf: () => 0, camera: { width: 1, height: 1 }, debug: {}, obs: {}, hosts: {}, travel: seed === null ? null : { obs: { imagined }, stars: { system: systemOf(spec(seed)) } } });
const ask = async (seed: number | null, action: string, imagined?: number) => (await askBare(sessionAt(seed, imagined), ['star-life', action])).value;

it('gives the one record of a cell, and says why it cannot speak of a star', async () => {
  expect(await ask(null, 'particle')).toMatchObject({ storeCapacityJ: 1.5e6 });
  await expect(ask(null, 'star')).rejects.toThrow('No star here. Use go star');
});

it('says of the star here whether it can have it and why, and what is not in yet', async () => {
  const answers = await Promise.all(Array.from({ length: 40 }, (_, seed) => ask(seed + 1, 'star'))) as { canHaveIt: boolean; why: string[]; ifOneCellHasLanded: { stage: string }[]; arrival: string }[];
  expect(new Set(answers.map(a => a.canHaveIt))).toEqual(new Set([true, false]));
  for (const a of answers) {
    expect(a.why.length).toBeGreaterThan(0);
    expect(a.arrival).toMatch(/^Not in yet/);
    expect(a.ifOneCellHasLanded.some(p => p.stage === 'bloom')).toBe(a.canHaveIt);
  }
});

it('nothing where imagined life is off', async () => {
  expect(await ask(1, 'star', 0)).toMatchObject({ canHaveIt: false, why: ['Imagined life is off in this universe.'], ifOneCellHasLanded: [] });
});

it('tells what one landed cell would do, on the star here, only where imagined life is on', async () => {
  const hosts = (await Promise.all(Array.from({ length: 40 }, async (_, seed) => ({ seed: seed + 1, can: (await ask(seed + 1, 'star') as { canHaveIt: boolean }).canHaveIt })))).filter(h => h.can);
  const told = await ask(hosts[0]!.seed, 'history') as { dates: { year: number }[] };
  expect(told.dates.at(-1)!.year).toBe(1000);
  await expect(ask(hosts[0]!.seed, 'history', 0)).rejects.toThrow('Imagined life is off');
});
