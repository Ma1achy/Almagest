import { expect, it, vi } from 'vitest';
import { failed, succeeded } from '../../../../../../src/core/result';
import { texelM } from '../../../../../../src/core/math/geometry/cube';
import { plugs } from '../../../../../../src/session/plug/cards';
import type { Plug, VerbAsk } from '../../../../../../src/session/plug/contract';
import { facesFor } from '../../../../../../src/session/plug/faces';
import { NONE as how } from '../../../../../../src/universe/common';
import type { FieldSite } from '../../../../../../src/search/field/site';
import { parse } from '../../../../../../src/ui/verbs.mjs';

const address = '10/273/448/247/0>8/12/3/0/17>A1';
const owner = plugs.find(p => p.id === 'surface')!;
const verb = owner.verbs!.find(v => v.name === 'surface')!;
const seed = 42, moment = 123n;
const normal: [number, number, number] = [0, 0, 1];
const placement = { index: 7, reason: 'Test placement' };
const here = { stuffId: 'granite', roughness: .5, normal, coveredM: .01, placement };

function fixture(absent = false) {
  const surface = vi.fn(() => absent ? failed({ kind: 'nothing-there', address, what: 'surface' } as const) : succeeded(here));
  const of = vi.fn(async () => succeeded({ surface }));
  const picture: Plug = { id: 'test', name: 'Test', ticket: 'test', gives: { picture: { open: async () => ({ of }) } } };
  const take = facesFor([picture, plugs.find(p => p.id === 'stuffs')!], { seed, how })(owner);
  const ask: VerbAsk = { args: ['0', '0', '2', '0.01', address], flags: { why: 'true' }, seed, how, moment, address: null, take };
  return { ask, of, surface };
}

it('reads the same recipe as stuff with the supplied direction, width, date and reason', async () => {
  const { ask, of, surface } = fixture();
  const result = await verb.answer(ask);
  expect(of).toHaveBeenCalledWith({ address, moment });
  expect(surface).toHaveBeenCalledWith({ direction: normal, cellM: .01 });
  const stuff = plugs.find(p => p.id === 'stuffs')!.verbs!.find(v => v.name === 'stuff')!;
  const resultOfStuff = await stuff.answer({ ...ask, address, args: ['recipe', 'granite'] });
  expect(resultOfStuff.ok).toBe(true);
  expect(result).toMatchObject({ ok: true, value: { address, moment, seed, why: placement,
    illumination: { kind: 'not-in-yet', face: 'light' },
    recipe: resultOfStuff.ok && (resultOfStuff.value as { recipe: unknown }).recipe } });
});

it('refuses a missing surface and invalid command widths and directions', async () => {
  const { ask } = fixture(true);
  expect(await verb.answer(ask)).toMatchObject({ ok: false, error: { kind: 'nothing-there', what: 'surface' } });
  for (const args of [['1','0','0','0'], ['0','0','0','1'], ['1','0','0','NaN'], ['1']]) {
    expect(() => parse(['surface', ...args])).toThrow(/Give/);
    expect(await verb.answer({ ...ask, args })).toMatchObject({ ok: false, error: { kind: 'usage' } });
  }
  expect(await verb.answer({ ...ask, args: ['0','0','1','1','legacy/address'] })).toMatchObject({ ok: false, error: { kind: 'usage' } });
});

it('asks for the surface field at the ground cell size and reports missing places', async () => {
  const field = (await owner.fields!.open())[0]!;
  expect(field.id).toBe('ground.surface');
  for (const absent of [true, false]) {
    const { ask, surface } = fixture(absent);
    const opened = await field.from!({ address, moment }, ask.take);
    expect(opened.ok).toBe(true);
    const site = { body: () => ({ radius: 1000 }), point: { dir: normal, groundLevel: 4 } } as FieldSite;
    expect(opened.ok && opened.value(site)).toBe(absent ? 'No surface here' : 'granite');
    expect(surface).toHaveBeenCalledWith({ direction: normal, cellM: texelM(1000, 4) });
  }
});

it('lists surface keys and units even without providers or a page', async () => {
  const { ask } = fixture();
  const result = await verb.answer({ ...ask, args: [] });
  expect(result).toMatchObject({ ok: true, value: expect.arrayContaining([
    expect.objectContaining({ id: 'vertices', unit: 'px' }),
    expect.objectContaining({ id: 'grain-size', unit: 'm' }),
    expect.objectContaining({ id: 'surface-level', unit: 'level' }),
    expect.objectContaining({ id: 'shine', unit: 'nMgy/sr' }),
  ]) });
});

it('reads the view register and frame directly through the agent visit', async () => {
  const { ask } = fixture();
  const commands = plugs.find(p => p.id === 'engine-debug')!.verbs!;
  const run = (name: string, request: VerbAsk) => commands.find(v => v.name === name)!.answer(request);
  const views = await run('views', ask);
  expect(views).toMatchObject({ ok: true, value: expect.arrayContaining([expect.objectContaining({ id: 'triangle-size', unit: 'px²' })]) });
  expect(await run('frame', ask)).toMatchObject({ ok: false, error: { kind: 'part-not-in-yet' } });
  const read = vi.fn(() => ({ chosen: { ground: 7 } }));
  const request = { ...ask, agent: { read } };
  expect(await run('frame', request)).toEqual(succeeded({ chosen: { ground: 7 } }));
  expect(read).toHaveBeenCalledWith('frame');
});
