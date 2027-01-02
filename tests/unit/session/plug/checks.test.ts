import { openWeb } from '../../engine/render/web/open';
import { expect, it, vi } from 'vitest';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { DEBUG } from '../../../../src/engine/run/config/debug-overlay';
import { StarSelection } from '../../../../src/engine/render/star-life/level';
import { emptyWebSelection } from '../../../../src/engine/render/level/web';
import { worldLevels } from '../../../../src/session/levels';
import { flightFrames } from '../../../../src/universe/time/scene-frames';
import { readPlugs } from '../../../../src/session/plug/read.mjs';
import type { BareRequest } from '../../../../src/engine/render/frame/choice';
import { FlatScene } from '../../../../src/engine/render/debug-picture/scene';
import type { OpenWorld, WorldAsk } from '../../../../src/engine/render/level/open-world';
import type { Cell, Eye, WorldLevel } from '../../../../src/engine/render/level/world';
import { fieldList } from '../../../../src/search/field/list.dev';
import type { Field } from '../../../../src/search/field';
import { fields } from '../../../../src/search/fields';
import { plugs } from '../../../../src/session/plug/cards';
import type { Plug } from '../../../../src/session/plug/contract';
import { facesFor } from '../../../../src/session/plug/faces';
import { succeeded } from '../../../../src/core/result';
import type { Face, PlaceAsked, Take } from '../../../../src/universe/address/faces';
import { withPlugged } from '../../../../src/session/plug/fields';
import { pluggedJobs, pluggedNews } from '../../../../src/session/plug/jobs';
import { causesIn, isOn, listPlugs, plugFaults, valueOf, viewNamed } from '../../../../src/session/plug/register';
import { CENSUS_VIEW, censusWorld } from '../../../../src/session/things/census-world';
import { READY_VIEW, readyWorld } from '../../../../src/session/worlds/readiness';
import { openPlugs } from '../../../../src/session/plug/worlds';
import { notOnBare, parse, verbs } from '../../../../src/ui/verbs.mjs';
import { commonIn, NONE, sameLaws, setCommon, type Settings } from '../../../../src/universe/common';
import { cosmologyIn } from '../../../../src/universe/cosmology';
import primordial from '../../../../src/kinds/cosmos/primordial/plug';
import { positionAt, UNIVERSE_CELL_PC, type Vec3 } from '../../../../src/core/physics/frames/coordinates';
import { cosmicGyrAt, momentFromDeltaGyr } from '../../../../src/universe/time/now';
import { standIns } from '../../names/stand-in';

declare module '../../../../src/universe/address/faces' {
  interface Faces { testWarmth: Face<number>; testWind: Face<number>; testWoods: Face<number> }
}

const HERE = { seed: 1, how: NONE };
const ANYWHERE = { address: '', moment: 0n }, says = (value: number): Face<number> => ({ of: async () => succeeded(value) });
const base = (id: string, more: Partial<Plug> = {}): Plug => ({ id, name: id, ticket: 'plug', ...more });
const level = (children: readonly string[] = [], address = 'x'): WorldLevel<Cell> => ({
  here: () => [{ address }], size: () => ({ distanceM: 1, radiusM: 1, errorM: 0 }), children: () => children, flat: () => {},
});
const world = (id: string, more: Partial<OpenWorld> = {}): OpenWorld => ({ roots: [id], levels: () => ({ [id]: level() }), ...more });
const request = { debug: {} } as BareRequest, asked = { request } as WorldAsk, eye = {} as Eye;
const settle = () => new Promise(done => setTimeout(done, 5));

it.each([
  [CENSUS_VIEW, () => censusWorld({ take: standIns({}), wake() {} })],
  [READY_VIEW, readyWorld],
] as const)('opens the view %s by the id that the list of views gives it', (name, open) => {
  const view = viewNamed(name);
  expect(view?.id).toBe(name);
  expect(Object.keys(open().levels({ request: { debug: { system: view!.id } } } as WorldAsk))).toEqual([name]);
});

it('finds a view that says its own plug twice', () => {
  const view = { id: 'woods/trees', label: 'Trees', sentence: 'Mark trees.' };
  expect(plugFaults([base('woods', { views: [view] })])).toEqual(['woods: its view woods/trees begins with its own id, which is put before it anyway']);
  expect(plugFaults([base('woods', { views: [{ ...view, id: 'trees' }] })])).toEqual([]);
});

it('holds sound plugs, each verb and field once', () => {
  expect(plugFaults(plugs)).toEqual([]);
  const names = verbs.map(v => v.name);
  expect(names.length).toBe(new Set(names).size);
  for (const card of plugs.flatMap(p => p.verbs ?? [])) {
    const verb = verbs.find(v => v.name === card.name)!;
    if (card.notOnBare) {
      expect(verb.bare).toBe(false);
      expect(notOnBare[card.name]).toBe(card.notOnBare);
    } else expect(verb.bareExample).toBe(card.example);
    expect(verb.actions).toEqual(card.actions && Object.keys(card.actions).filter(action => action !== '*'));
    for (const option of [...card.options ?? [], ...Object.keys(card.flags ?? {})]) expect(verb.options[option], option).toBeTruthy();
  }
});

it('accepts a field as a map name and checks the address argument', () => {
  const address = '10/35/-9/-16/0>9/0/1/1/69>A1';
  expect(parse(['map', 'height', address])).toMatchObject({ name: 'map', args: ['height', address] });
  expect(() => parse(['map', 'height', address, 'extra'])).toThrow('Use map NAME [ADDRESS]');
});

it('gives the command line the cards that the page has, without a build', async () => {
  const read = await readPlugs();
  expect(JSON.stringify(read)).toBe(JSON.stringify(plugs));
});

it('stands plants and stones in the one tree where they stood, from their own card', async () => {
  const worlds = openPlugs(plugs, HERE, () => {}), camera = defaultCamera(), frames = flightFrames(1);
  const picture = () => {
    const data: BareRequest = { address: 'home', time: 0n, camera, frames, viewChanged: true, debug: { ...DEBUG } };
    worlds.begin(data);
    const { roots, levels } = worldLevels(data, { around: openWeb(), worlds, selection: new StarSelection(), webSelection: emptyWebSelection(), bodies: null });
    return { roots, levels: Object.keys(levels).sort() };
  };
  expect(picture()).toEqual({ roots: ['web', 'galaxies'], levels: ['web', 'galaxies', 'stars', 'systems'].sort() });
  worlds.start();
  expect(worlds.late).not.toContain('things');
  const ground = { here: () => [], size: () => ({ distanceM: 1, radiusM: 1, errorM: 1 }), children: () => [], flat: () => {} } as unknown as WorldLevel<Cell>;
  const levels: Record<string, WorldLevel<Cell>> = { ground };
  worlds.hang(levels);
  levels.ground!.attached!({ address: 'ground' } as Cell, {} as Eye);
  expect(worlds.late).toContain('things');
  await vi.waitFor(() => { expect(worlds.late).toEqual([]); }, 60_000);
  expect(picture()).toEqual({ roots: ['web', 'galaxies'], levels: ['web', 'galaxies', 'stars', 'systems', 'things', 'inward', 'waters'].sort() });
  expect(worlds.faults).toEqual([]);
});

it('names each unsound plug', () => {
  const circle: Plug[] = [
    base('a', { reads: ['testWind'], gives: { testWarmth: { from: ['testWind'], open: async () => says(1) } } }),
    base('b', { reads: ['testWarmth'], gives: { testWind: { from: ['testWarmth'], open: async () => says(1) } } }),
  ];
  expect(plugFaults(circle).join('\n')).toContain('read each other: testWarmth, testWind, testWarmth');
  const say = (plug: Plug) => plugFaults([plug]).join('\n');
  expect(say(base('Bad id'))).toContain('small letters');
  expect(say(base('a', { onlyWith: 'rarity' }))).toContain('no setting');
  expect(say(base('a', { causes: { heat: { name: 'Heat', unit: 'K', usual: 9, least: 0, most: 1, step: .1 } } }))).toContain('range of heat');
  expect(say(base('a', { laws: { heat: { order: 0, name: 'Heat', unit: 'K', usual: 9, least: 0, most: 1, step: .1, none: () => null } } }))).toContain('range of heat');
  expect(plugFaults([
    base('a', { laws: { heat: { order: 0, name: 'Heat', unit: 'K', usual: 1, least: 0, most: 2, step: .1, none: () => null } } }),
    base('b', { laws: { heat: { order: 1, name: 'Heat', unit: 'K', usual: 1, least: 0, most: 2, step: .1, none: () => null } } }),
  ])).toEqual(['Two systems have the law heat']);
  expect(plugFaults([
    base('a', { views: [{ order: 0, id: 'dup', label: 'A', sentence: 'A' }] }),
    base('b', { views: [{ order: 1, id: 'dup', label: 'B', sentence: 'B' }] }),
  ])).toEqual(['Two systems have the view dup']);
  expect(plugFaults([base('a'), base('a')])).toEqual(['Two systems have the id a']);
});

it('answers for a giver that is not there, is off, reads in a circle or did not load', async () => {
  const reader = base('reader', { reads: ['testWarmth'] });
  const giver = base('giver', { onlyWith: 'peoples', gives: { testWarmth: { open: async () => says(288) } } });
  const fault = async (list: Plug[], how = NONE) => { const told = await facesFor(list, { seed: 1, how })(reader)('testWarmth'); return told.ok ? (await told.value.of(ANYWHERE)) : told.error; };
  expect(await fault([reader])).toEqual({ kind: 'not-in-yet', face: 'testWarmth', asker: 'reader' });
  expect(await fault([reader, giver])).toEqual({ kind: 'off', face: 'testWarmth', giver: 'giver' });
  expect(await fault([reader, giver], { ...NONE, peoples: .5 })).toEqual(succeeded(288));
  expect(await fault([reader, base('own', { gives: { testWarmth: { from: ['testWarmth'], open: async () => says(1) } } })])).toMatchObject({ kind: 'circle' });
  let tries = 0;
  const shaky = base('shaky', { gives: { testWarmth: { open: async () => { if (!tries++) throw Error('line cut'); return says(5); } } } });
  const take = facesFor([reader, shaky], HERE)(reader);
  expect(await take('testWarmth')).toMatchObject({ ok: false, error: { kind: 'not-loaded', why: 'Error: line cut' } });
  expect(await take('testWarmth')).toMatchObject({ ok: true });
  await expect(facesFor([base('b')], HERE)(base('b'))('testWind')).rejects.toThrow('among what it reads');
});

it('walks a shared face dependency once and reuses a checked giver', async () => {
  const reads = vi.fn(() => [] as const);
  const leaf = base('leaf', { gives: { testWarmth: { get from() { return reads(); }, open: async () => says(1) } } });
  const middle = base('middle', { gives: { testWind: { from: ['testWarmth'], open: async () => says(2) } } });
  const top = base('top', { gives: { testWoods: { from: ['testWarmth', 'testWind'], open: async () => says(3) } } });
  const reader = base('reader', { reads: ['testWoods'] });
  const take = facesFor([leaf, middle, top, reader], HERE)(reader);
  const opened = await take('testWoods');
  expect(opened.ok).toBe(true);
  expect(await take('testWoods')).toBe(opened);
  expect(await take('testWoods')).toBe(opened);
  expect(reads).toHaveBeenCalledTimes(1);
});

it('carries word of a change along everything that was asked, until nobody listens', async () => {
  let tell = (_: readonly string[]) => {}, kelvin = 280;
  const sun = base('sun', { gives: { testWarmth: { open: async () => ({ of: async () => succeeded(kelvin), moved: hear => { tell = hear; return () => { tell = () => {}; }; } }) } } });
  const next = (id: string, gives: 'testWind' | 'testWoods', from: 'testWarmth' | 'testWind') => base(id, { reads: [from], gives: { [gives]: { from: [from], open: async (take: Take) => ({
    of: async (asked: PlaceAsked) => { const below = await take(from); return below.ok ? below.value.of(asked).then(told => told.ok ? succeeded(told.value + 1) : told) : below; } }) } } });
  const reader = base('reader', { reads: ['testWoods'] }), take = facesFor([sun, next('air', 'testWind', 'testWarmth'), next('woods', 'testWoods', 'testWind'), reader], HERE)(reader);
  const woods = await take('testWoods');
  if (!woods.ok) throw Error('no woods');
  expect(await woods.value.of(ANYWHERE)).toEqual(succeeded(282));
  const heard: (readonly string[])[] = [], stop = woods.value.moved!(places => { heard.push(places); });
  await settle();
  kelvin = 300;
  tell(['10/1/2/3/0>8/1/2/3/4']);
  expect(heard).toEqual([['10/1/2/3/0>8/1/2/3/4']]);
  expect(await woods.value.of(ANYWHERE)).toEqual(succeeded(302));
  stop();
  tell(['10/1/2/3/0']);
  expect(heard).toHaveLength(1);
});

it('loads a system when first asked for: roots at the start, the rest when its parent opens, and one that is off never', async () => {
  const loaded: string[] = [], open = (id: string) => async () => { loaded.push(id); return world(id); };
  let woken = 0;
  const list = [base('root', { world: { open: open('root') } }), base('hung', { world: { under: ['systems'], open: open('hung') } }),
    base('people', { onlyWith: 'peoples', world: { open: open('people') } })];
  const worlds = openPlugs(list, HERE, () => { woken++; });
  expect(loaded).toEqual([]);
  worlds.start();
  expect(worlds.late).toEqual(['root']);
  await settle();
  expect([loaded, worlds.late, woken]).toEqual([['root'], [], 1]);
  const picture = (own: string[], resolved = true) => {
    worlds.begin(request);
    const { roots, levels } = worlds.levels(asked), all: Record<string, WorldLevel<Cell>> = { systems: level(own), ...levels };
    worlds.hang(all);
    const item = { address: 'x' }, systems = all.systems!;
    const children = systems.children(item, eye);
    expect(children).toEqual(own);
    return { roots, children: resolved ? [...children, ...systems.attached?.(item, eye) ?? []] : children };
  };
  expect(picture([], false)).toEqual({ roots: ['root'], children: [] });
  await settle();
  expect(loaded).toEqual(['root']);
  expect(picture(['ground'])).toEqual({ roots: ['root'], children: ['ground'] });
  await settle();
  expect(loaded).toEqual(['root', 'hung']);
  expect(picture(['ground'])).toEqual({ roots: ['root'], children: ['ground', 'hung'] });
  expect(picture([], false).children).toEqual([]);
  expect(picture([]).children).toEqual(['hung']);
});

it('keeps the order of ids whatever arrives first, and what was put by hand before a system came', async () => {
  const late = new Map<string, () => void>(), items = { override: null, entries: [] }, seen: unknown[] = [];
  const waits = (id: string) => base(id, { world: { open: () => new Promise<OpenWorld>(done => { late.set(id, () => { done(world(id, { begin: r => { if (id === 'a') seen.push(r.items); } })); }); }) } });
  const worlds = openPlugs([waits('a'), waits('b')], HERE, () => {});
  worlds.start();
  worlds.begin({ ...request, items });
  late.get('b')!(); await settle(); late.get('a')!(); await settle();
  worlds.begin(request); worlds.begin(request);
  expect(worlds.levels(asked).roots).toEqual(['a', 'b']);
  expect(seen).toEqual([items, undefined]);
});

it('asks for first light by view, eye or epoch and keeps pending work out of ordinary visits', () => {
  const frames = flightFrames(1), camera = defaultCamera(), cosmos = cosmologyIn(NONE);
  const home: BareRequest = { ...request, address: 'home', frames, camera, time: 0n };
  const root = frames.scene.parent!;
  const distancePc = cosmos.comovingMpc(6) * UNIVERSE_CELL_PC;
  const flyPos: Vec3 = [0, 0, 0];
  const far = { ...camera, mode: 'fly' as const, flyPos, place: { at: positionAt(root, [distancePc, 0, 0]), flyPos } };
  const early = momentFromDeltaGyr(cosmos.ageGyr(6) - cosmicGyrAt(0n, NONE));
  const visits: BareRequest[] = [{ ...home, debug: { ...home.debug, system: 'primordial/first-light' } },
    { ...home, camera: far }, { ...home, time: early }];
  for (const needed of visits) {
    const worlds = openPlugs([primordial], HERE, () => {});
    const choose = (data: BareRequest) => {
      worlds.begin(data);
      const levels = { web: level() };
      worlds.hang(levels);
      levels.web.attached?.({ address: 'web' }, eye);
      return worlds.late;
    };
    expect(choose(home)).toEqual([]);
    expect(choose(needed)).toEqual(['primordial']);
    expect(choose(home)).toEqual([]);
  }
});

it('tells of a system that throws or takes a strange name, and the others stand', async () => {
  const list = [base('good', { world: { open: async () => world('good', { drawView: (_, view) => { drawn.push(view); } }) } }),
    base('thrown', { world: { open: async () => world('thrown', { levels: () => { throw Error('no star'); } }) } }),
    base('thief', { world: { open: async () => world('thief', { roots: [], levels: () => ({ ground: level() }) }) } })], drawn: string[] = [];
  const worlds = openPlugs(list, HERE, () => {});
  worlds.start(); await settle(); worlds.begin(request);
  expect(Object.keys(worlds.levels(asked).levels)).toEqual(['good']);
  expect(worlds.levels(asked).roots).toEqual(['good']);
  expect(worlds.faults.join('\n')).toMatch(/thief: name the level ground thief or thief\/[^]*thrown: Error: no star/);
  worlds.draw(new FlatScene(), { ...request, debug: { system: 'good/marks' } } as BareRequest);
  expect(drawn).toEqual(['marks']);
});

it('loads the jobs of a system with its first call', async () => {
  let loads = 0;
  const jobsOf = pluggedJobs([base('wind', { jobs: async () => { loads++; return [{ id: 'wind/map', jobs: { make: { estimateMs: 1, run: () => ({ n: 7 }) } } }]; } })]);
  expect(jobsOf('tree')).toBeUndefined();
  expect(jobsOf('windmill')).toBeUndefined();
  expect(loads).toBe(0);
  const run = await jobsOf('wind/map')!;
  if (!run.ok) throw Error(run.error.why);
  await jobsOf('wind/map');
  expect((await run.value({ id: 1, source: 'wind/map', job: 'make', data: null }))!.reply).toMatchObject({ made: { n: 7 } });
  expect(loads).toBe(1);
  const shaky = pluggedJobs([base('wind', { jobs: async () => { if (loads++ < 2) throw Error('line cut'); return []; } })]);
  expect(await shaky('wind')).toEqual({ ok: false, error: { kind: 'not-loaded', system: 'wind', why: 'Error: line cut' } });
  expect(await shaky('wind')).toMatchObject({ ok: true });
  const groups: string[] = [], seen: unknown[] = [];
  const split = base('planet', { jobs: {
    eager: ['fast'], topics: ['map'],
    open: async group => { groups.push(group ?? 'none'); return [{ id: 'planet', jobs: { [group === 'eager' ? 'fast' : 'slow']: { estimateMs: 1, run: () => ({ g: group }) } } }]; },
    news: (_topic, value) => { seen.push(value); },
  } });
  const fallback = base('other', { jobs: { fallback: true, open: async () => [{ id: 'tree', jobs: { make: { estimateMs: 1, run: () => ({ ok: 1 }) } } }] } });
  const jobsSplit = pluggedJobs([split, fallback]);
  const fast = await jobsSplit('planet', 'fast')!;
  expect(fast.ok && (await fast.value({ id: 1, source: 'planet', job: 'fast', data: null }))!.reply).toMatchObject({ made: { g: 'eager' } });
  expect(groups).toEqual(['eager']);
  const slow = await jobsSplit('planet', 'slow')!;
  expect(slow.ok && (await slow.value({ id: 2, source: 'planet', job: 'slow', data: null }))!.reply).toMatchObject({ made: { g: 'rest' } });
  expect(groups).toEqual(['eager', 'rest']);
  const tree = await jobsSplit('tree', 'make')!;
  expect(tree.ok && (await tree.value({ id: 3, source: 'tree', job: 'make', data: null }))!.reply).toMatchObject({ made: { ok: 1 } });
  await pluggedNews([split, fallback])('map', { n: 3 });
  expect(seen).toEqual([{ n: 3 }]);
});

it('puts the fields of systems in at their scale, and tells of those that clash or did not load', async () => {
  const field = (id: string, scale: Field['scale']): Field => ({ id, name: id, unit: '1', scale, family: 'physics', range: 'sample', colour: 'linear', shape: 'body', finest: '', cost: '', state: 'used', source: '', reads: [] });
  const own = [field('system.a', 'system'), field('ground.a', 'ground')];
  const { fields: all, faults } = await withPlugged(own, [
    base('one', { fields: { science: 'climate', open: async () => [field('planet.b', 'planet'), field('ground.a', 'ground')] } }),
    base('two', { fields: { open: async () => { throw Error('gone'); } } }),
    base('first', { fields: { order: -1, open: async () => [field('planet.a', 'planet')] } }),
  ]);
  expect(all.map(f => f.id)).toEqual(['system.a', 'planet.a', 'planet.b', 'ground.a']);
  expect(all[2]!.science).toBe('climate');
  expect(faults).toEqual(['one: there is a field ground.a already', 'The fields of two did not load: Error: gone']);
  expect(fieldList.map(f => f.id)).toEqual(fields.map(f => f.id));
});

it('keeps the settings of systems beside those of the universe', () => {
  const plug = base('town', { onlyWith: 'rarity', causes: { rarity: { name: 'Towns', unit: 'share', usual: 0, least: 0, most: 1, step: .25 } } });
  expect(isOn(plug, NONE)).toBe(false);
  const held: Settings = {};
  setCommon(held, { ...NONE, systems: { 'town.rarity': .6 } });
  const how = commonIn(JSON.parse(JSON.stringify(held)));
  expect(valueOf(plug, 'rarity', how)).toBe(.5);
  expect(isOn(plug, how)).toBe(true);
  expect(sameLaws(how, NONE)).toBe(false);
  setCommon(held, NONE);
  expect(held).toEqual({});
  expect(commonIn({})).toEqual(NONE);
  const ids = causesIn([plug]).map(c => c.id);
  expect(ids.slice(0, 2)).toEqual(['imagined', 'peoples']);
  expect(ids.at(-1)).toBe('town.rarity');
  expect(listPlugs(how, [plug])[0]).toMatchObject({ on: true, causes: [{ id: 'town.rarity', value: .5 }] });
});

it('does not compile a wrong plug', () => {
  const wrong = [
    // @ts-expect-error a plug has a ticket
    { id: 'a', name: 'A' } satisfies Plug,
    // @ts-expect-error a level hangs under one that is there
    { ...base('a'), world: { under: ['moons'], open: async () => world('a') } } satisfies Plug,
    // @ts-expect-error a face is one that somebody wrote down
    { ...base('a'), reads: ['nothing'] } satisfies Plug,
    // @ts-expect-error a giver gives the whole face
    { ...base('a'), gives: { testWarmth: { open: async () => ({ kelvin: 1 }) } } } satisfies Plug,
    // @ts-expect-error a verb answers with a Result
    { ...base('a'), verbs: [{ name: 'a', help: '', example: '', answer: async () => 1 }] } satisfies Plug,
  ];
  expect(wrong.length).toBe(5);
});
