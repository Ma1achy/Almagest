import { expect, it, vi } from 'vitest';

const planted = vi.hoisted(() => ({
  id: 'planted-tools', name: 'Planted tools', ticket: 'planted',
  fields: { open: async () => [{ id: 'test.length', name: 'Length', unit: 'm', scale: 'web' }] },
  views: [{ id: 'extent', label: 'Extent', sentence: 'Show the extent', scale: 'm' }],
  reads: ['changes'],
  async doctor({ seed, address, moment }, take) {
    const changes = await take('changes');
    const told = changes.ok && await changes.value.of({ address, moment });
    return { of: 'planted', state: 'healthy', says: [seed, address, moment, told?.value.value('name')].join(' ') };
  },
  verbs: [{
    name: 'measure-test', words: 'length', inputs: 'length:number:m',
    example: 'measure-test 3 --maximum 5', flags: { maximum: 'metres' },
    checks: [{
      holds: ({ args, flags }) => Number(args[0]) <= Number(flags.maximum),
      say: 'Give a length at or below --maximum',
    }],
    answer: async ({ args }) => ({ ok: true, value: { lengthM: Number(args[0]) } }),
  }],
}));

vi.mock('../../../../src/core/plugs/cards', async original => ({
  plugCards: [...(await original()).plugCards, planted],
}));

import { parse, verbs } from '../../../../src/ui/verbs.mjs';
import { plugs } from '../../../../src/session/plug/cards';
import { withPlugged } from '../../../../src/session/plug/fields';
import { viewNamed, verbNamed } from '../../../../src/session/plug/register';
import { visitFaces } from '../../../../src/session/plug/visit-faces';
import { UniverseChanges } from '../../../../src/names/change/updates';
import { HOME } from '../../../../src/universe/address/home';
import { placeKey } from '../../../../src/universe/address/place-key';
import { galaxyAddrKey } from '../../../../src/names/change/address';
import { NONE } from '../../../../src/universe/common';
import { doctor } from '../../../../src/ui/agent/doctor.dev';
import measures from '../../../../src/app/measure/bench/plug';
import { measureVisit } from '../../../../src/app/measure/visit.dev';
import routes from '../../../../src/app/measure/routes/plug';
import watch from '../../../../src/app/measure/frame/plug';
import screen from '../../../../src/app/measure/plug';
import profile from '../../../../src/session/profile/plug';

it('uses a planted card for flags, units, validation and its answer', async () => {
  expect(verbs.find(card => card.name === 'measure-test')).toMatchObject({
    arguments: [{ word: 'length', type: 'number', unit: 'm' }], options: { maximum: 'metres' },
  });
  const asked = parse(['--maximum', '5', 'measure-test', '3']);
  expect(asked).toMatchObject({ name: 'measure-test', args: ['3'], flags: { maximum: '5' } });
  expect(() => parse(['measure-test', '6', '--maximum', '5'])).toThrow('Give a length at or below --maximum');
  const { card } = verbNamed('measure-test');
  expect(await card.answer(asked)).toEqual({ ok: true, value: { lengthM: 3 } });
});

it('lets a profiling verb give an answer without any central page dispatcher', async () => {
  const fps = profile.verbs.find(card => card.name === 'fps');
  const numbers = { framesPerSecond: 12, pageMs: 3 };
  expect(await fps.answer({ live: { numbers: () => numbers } })).toEqual({ ok: true, value: numbers });
});

it('lets the proof card answer without a verb-name callback', async () => {
  const request = { args: ['list'], flags: {}, measure: async () => measureVisit({}, {}) };
  expect(await measures.verbs[0].answer(request)).toMatchObject({ ok: true, value: { names: expect.arrayContaining(['seam']) } });
});

it('gets the field, view and diagnosis from the same planted plug', async () => {
  const plug = plugs.find(card => card.id === 'planted-tools');
  const { fields } = await withPlugged([], [plug]);
  expect(fields).toMatchObject([{ id: 'test.length', unit: 'm' }]);
  expect(viewNamed('planted-tools/extent')).toMatchObject({ id: 'planted-tools/extent', scale: 'm' });
  const store = new UniverseChanges({ seed: 23 }), open = visitFaces();
  const address = placeKey({ galaxy: galaxyAddrKey(HOME) });
  store.set({ galaxy: HOME }, 'name', 'Found');
  const session = {
    faces: async () => open({ seed: 23, how: NONE }, store),
    camera: { mode: 'orbit', width: 24, height: 24 }, gpu: { phase: 'ready', faults: {} },
    flat: { numbers: {}, startup: {}, answer: { reading: { eye: { address: address }, late: [] } }, host: { stats: {}, picture: { states: () => ({}) }, scanLight() {} }, askAside: async () => ({ ok: true, value: { late: [], coarse: [], caps: [], stages: [], refusals: [], refusalsDropped: 0, ground: [], over: 0, leftOut: 0, chosen: {} } }) },
    clock: { now: 17n }, obs: { universeSeed: 23 }, debug: { system: 'bare' },
  };
  expect((await doctor(session)).checks).toContainEqual({ of: 'planted', state: 'healthy', says: [23, address, 17, 'Found'].join(' ') });
});

it('lets bench, watch and record handle their own requests', async () => {
  const request = { args: ['list'], flags: {}, measure: async () => measureVisit({}, {}) };
  expect(await routes.verbs[0].answer(request)).toMatchObject({ ok: true, value: { routes: expect.arrayContaining(['galaxy']) } });
  expect(await watch.verbs[0].answer({ args: [], flags: {} })).toMatchObject({ ok: false, error: { kind: 'usage', say: 'Open a visit before measuring' } });
  const flags = { seconds: '2' }, recordWindow = vi.fn(async () => ({ seconds: 2 }));
  vi.stubGlobal('window', { recordWindow });
  try {
    expect(await screen.verbs[0].answer({ flags, measure: request.measure })).toEqual({ ok: true, value: { seconds: 2 } });
    expect(recordWindow).toHaveBeenCalledWith(flags);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('answers the stamp card with the real clock and picture column names', async () => {
  const stamp = profile.verbs.find(card => card.name === 'stamp');
  const screenStamp = { layout: 'test rows', rows: () => [{ tick: 3, clock: 1.25, picture: 7 }] };
  vi.stubGlobal('window', { screenStamp });
  vi.stubGlobal('__ALMAGEST_VERSION__', 'test');
  try {
    const measure = async () => measureVisit({ camera: {}, debug: {}, clock: { now: 0n } }, {});
    expect(await stamp.answer({ flags: {}, measure })).toMatchObject({
      ok: true, value: { build: 'local test', layout: 'test rows', columns: ['tick', 'clock', 'picture'], rows: [[3, 1.25, 7]] },
    });
  } finally {
    vi.unstubAllGlobals();
  }
});

it('answers the agent cards through the visit operations they need', async () => {
  const controls = { controls: [{ name: 'View' }] };
  const state = { camera: { widthPx: 24 } }, history = { lines: 1, text: 'where' };
  const copied = vi.fn(async () => ({ copied: true }));
  const agent = {
    state: () => state, status: () => ({ systemCount: 1 }), page: () => controls, history: () => history, copyHistory: copied,
    clearHistory: () => ({ cleared: 1 }), read: path => path, check: condition => ({ condition }),
    set: (path, value) => ({ path, value }),
  };
  const reply = (name, args = []) => verbNamed(name).card.answer({ args, flags: {}, agent });
  expect(await reply('state')).toEqual({ ok: true, value: state });
  expect(await reply('page')).toEqual({ ok: true, value: controls });
  expect(await reply('export')).toEqual({ ok: true, value: history });
  expect(await reply('copy')).toEqual({ ok: true, value: { copied: true } });
  expect(copied).toHaveBeenCalledOnce();
  expect(await reply('clear')).toEqual({ ok: true, value: { cleared: 1 } });
  expect(await reply('read', ['camera.widthPx'])).toEqual({ ok: true, value: 'camera.widthPx' });
  expect(await reply('check', ['camera.widthPx', '>', '0'])).toEqual({ ok: true, value: { condition: 'camera.widthPx > 0' } });
  expect(await reply('set', ['camera.fovYDeg', '40'])).toEqual({ ok: true, value: { path: 'camera.fovYDeg', value: '40' } });
});

it('reports the history that was copied if another command arrives during the clipboard write', async () => {
  const { clearHistory, copyHistory, keep } = await import('../../../../src/ui/agent/history.dev');
  const written = Promise.withResolvers();
  const writeText = vi.fn(() => written.promise);
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  clearHistory();
  try {
    keep('where', { asked: 'where', went: 'ok' });
    const copy = copyHistory();
    keep('state', { asked: 'state', went: 'ok' });
    written.resolve();
    expect(await copy).toEqual({ copied: 1 });
    expect(writeText).toHaveBeenCalledWith('where\n  ok');
  } finally {
    clearHistory();
    vi.unstubAllGlobals();
  }
});

it('answers grid and pixel questions through their typed visit controls', async () => {
  for (const [verb, args, flags] of [['dump', ['web'], { grid: '3' }], ['pixel', ['3', '4'], { why: true }]]) {
    const answer = vi.fn(async () => ({ ok: true, value: { verb } }));
    const { card } = verbNamed(verb);
    expect(await card.answer({ args, flags, visit: { tools: { [verb]: answer } } })).toEqual({ ok: true, value: { verb } });
    expect(answer).toHaveBeenCalledWith(args, flags);
  }
});
