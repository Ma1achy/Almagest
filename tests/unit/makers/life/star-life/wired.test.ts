import { expect, it } from 'vitest';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { systemOf } from '../../../../../src/engine/run/worlds/work';
import type { BareSession } from '../../../../../src/session/index';
import { askBare } from '../../../../../src/ui/agent/serve.dev';
import { sessionFor } from '../../../engine/render/frame/session';

const spec = (seed: number) => ({ seed, mass: 1, age: 4.6, metals: 0 });
const sessionAt = (seed: number | null, imagined = 1): BareSession => {
  const session = sessionFor(1, defaultCamera(1, 1));
  if (seed !== null) {
    const stars = { focus: { system: systemOf(spec(seed)) }, get system() { return this.focus.system; } };
    session.travel = { obs: { imagined }, stars, place: () => ({ at: [0, 0, 0] }) } as unknown as BareSession['travel'];
  }
  return session;
};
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
