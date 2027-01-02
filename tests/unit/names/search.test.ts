import { valueOf } from './value';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { openCatalogue, addressRow } from '../../../src/universe/catalogue';
import { steps, YEAR_S } from '../../../src/universe/time/clock';
import { NONE } from '../../../src/universe/common';
import { defaultCosmology } from '../../../src/core/physics/cosmology';
import { nowIn } from '../../../src/universe/time/now';
import { EARTH_KG, EARTH_M, SUN_KG } from '../../../src/universe/systems/record';
import { makeSystem } from '../../../src/universe/systems/make';
import { ALL_SCENARIOS } from '../../../src/makers/cosmos/galaxy/presets';
import { HOME } from '../../../src/session/universe';
import { read } from '../../../src/search/ask';
import { Finder, LIMITS, type Hit, type Look, type Told } from '../../../src/search/find/match';
import { specOf } from '../../../src/search/find/spec';
import { SearchClient, type Port } from '../../../src/search/client';
import { UniverseChanges } from '../../../src/names/change/updates';
import { serveSearch, type FromSearch, type ToSearch } from '../../../src/search/service';
import { worldKind, type StarAt, type Vector3 } from '../../../src/names/place/where';
import type { Vec3 } from '../../../src/universe/interface';

const cosmos = defaultCosmology();

let q = 5; const rnd = () => (q = q * 48271 % 2147483647) / 2147483647;
const stars: StarAt[] = Array.from({ length: 400 }, (_, i) => ({ in: [9, i, 3, 0, 5] as const, seed: Math.floor(rnd() * 2 ** 53), at: [0, 1, 2].map(() => (rnd() - .5) * .02) as Vector3, light: 10 ** (-3 + 4 * rnd()), age: .1 + 12 * rnd(), metals: rnd() - .6 }));
const sky = openCatalogue({ seed: 1 }), place = valueOf(sky.recordNow(HOME, cosmos.etaNowMpc)).place, look: Look = { galaxy: HOME, place, at: [0, 0, 0], unitPc: 4700, stars };
const isHit = (x: Hit | Told): x is Hit => 'where' in x;
const all = async (f: Finder, text: string, o = {}) => { const out: (Hit | Told)[] = []; for await (const h of f.ask(text, o)) out.push(h); return { hits: out.filter(isHit), notes: out.filter(x => !isHit(x)).map(x => (x as Told).note) }; };

describe('reading a question', () => {
  it('kinds, orders and limits', () => {
    expect(read('Ringed planet warmer than 300 K')).toEqual({ question: { aim: { of: 'world' }, order: 'near', range: { kelvin: [300, Infinity] }, ringed: true }, rest: '' });
    expect(read('ocean worlds with two suns').question).toEqual({ aim: { of: 'world', kinds: ['ocean world'] }, order: 'near', range: { suns: [2, 2] } });
    expect(read('the biggest galaxy').question).toMatchObject({ aim: { of: 'galaxy' }, order: 'big' }); expect(read('barred spiral galaxies').question).toMatchObject({ aim: { of: 'galaxy', kinds: ['barred spiral'] } });
    expect(read('nearest red dwarfs within 10 light years').question).toMatchObject({ aim: { of: 'star', kinds: ['red dwarf'] }, range: { distance: [-Infinity, expect.closeTo(3.06601, 6)] } });
    expect(read('planet between -20 and 40 celsius').question!.range.kelvin![0]).toBeCloseTo(253.15); expect(read('moon heavier than 0.1 earths').question).toMatchObject({ aim: { of: 'world', moon: true }, range: { massKg: [.1 * EARTH_KG, Infinity] } });
    expect(read('Loronot, Kepea')).toMatchObject({ question: null, rest: 'loronot kepea' });
  });
  it('takes any text', () => { for (const t of ['', ' ', '((((', 'a'.repeat(5000), '\u0000☃', 'planet planet planet']) expect(() => read(t)).not.toThrow(); });
});

it('uses the named mass and radius units even for a different kind of body', () => {
  const finder = new Finder(null), system = makeSystem(specOf(stars[0]!));
  const planet = { ...system.bodies[0]!, kind: 'planet' as const, mass: EARTH_KG, radius: EARTH_M };
  const dwarf = { ...system.bodies[0]!, kind: 'star' as const, gone: { kind: 'white dwarf' as const, born: 1, since: 1 }, radius: 3 * EARTH_M };
  const heavy = read('planets heavier than 0.01 suns').question!;
  expect(heavy.range).toEqual({ massKg: [0.01 * SUN_KG, Infinity] });
  expect(finder.fits(heavy, planet, system)).toBeNull();
  expect(finder.fits(heavy, { ...planet, mass: 0.02 * SUN_KG }, system)).toBe(0);
  const small = read('white dwarfs smaller than 2 earths').question!;
  expect(small.range).toEqual({ radiusM: [-Infinity, 2 * EARTH_M] });
  expect(finder.fits(small, dwarf, system)).toBeNull();
  expect(finder.fits(small, { ...dwarf, radius: EARTH_M }, system)).toBe(0);
});

describe('finding', () => {
  let f: Finder; beforeAll(() => { f = new Finder(sky); f.setScenes(ALL_SCENARIOS.map(s => ({ id: s.id, label: s.label, seed: s.params.seed }))); f.move(look); });
  it('worlds: the same, in the same order, as a look into every star', async () => {
    const away = (s: StarAt) => Math.hypot(...s.at) * 4700, want = [...stars].sort((a, b) => away(a) - away(b)).flatMap(s => makeSystem(specOf(s)).bodies.filter(b => b.kind === 'planet' && worldKind(b) === 'ocean world').map(b => `${s.seed}/${b.id}`)).slice(0, 15);
    const { hits } = await all(f, 'ocean world', { max: 15 }); expect(want.length).toBeGreaterThan(5); expect(hits.map(h => `${h.where.star!.seed}/${h.where.body}`)).toEqual(want);
    expect(hits.every(h => h.kind === 'ocean world' && h.number!.startsWith('UnS'))).toBe(true); expect(hits.map(h => h.distance)).toEqual([...hits.map(h => h.distance!)].sort((a, b) => a - b));
  });
  it('orders and limits hold for what is given back', async () => {
    const hot = await all(f, 'hottest planet', { max: 5 }), k = hot.hits.map(h => makeSystem(specOf(h.where.star!)).bodies.find(b => b.id === h.where.body)!.warmth); expect(k).toEqual([...k].sort((a, b) => b - a)); expect(k[0]).toBe(Math.max(...stars.flatMap(s => makeSystem(specOf(s)).bodies.filter(b => b.kind === 'planet').map(b => b.warmth))));
    const two = await all(f, 'gas giant with two suns', { max: 5 }); for (const h of two.hits) expect(makeSystem(specOf(h.where.star!)).bodies.filter(b => b.kind === 'star').length).toBe(2);
    expect((await all(f, 'planet warmer than 90000 K')).notes).toContain('Nothing found');
  });
  it('nearest galaxies come nearest first and are really there', async () => {
    const { hits } = await all(f, 'galaxy', { max: 12 }); expect(hits.length).toBe(12); expect(hits[0]!.where.galaxy).toEqual(HOME); expect(hits[0]!.distance).toBeLessThan(1);
    const d = hits.map(h => h.distance!); expect(d).toEqual([...d].sort((a, b) => a - b)); for (const h of hits) expect(f.about(h.where)).toEqual(h);
    const e = sky.around(place, 2, { etaNow: cosmos.etaNowMpc, s: 0, origin: { cell: [0, 0, 0] as Vec3, offset: [0, 0, 0] as Vec3 } }, 1e10), inside = new Set(Array.from({ length: e.count }, (_, i) => JSON.stringify(addressRow(e, i)))); expect(hits.filter(h => h.distance! < 1.9e6).every(h => inside.has(JSON.stringify(h.where.galaxy)))).toBe(true);
  });
  it('by number and by name, from what it has itself given', async () => {
    const world = (await all(f, 'planet', { max: 3 })).hits[2]!, galaxy = (await all(f, 'spiral', { max: 1 })).hits[0]!;
    for (const h of [world, galaxy]) expect((await all(f, h.number!)).hits[0]).toEqual(h);
    expect((await all(f, galaxy.full)).hits.map(h => h.number)).toContain(galaxy.number);
    expect((await all(f, world.full)).hits.map(h => h.number)).toContain(world.number);
    expect((await all(f, 'andromeda')).hits[0]!.name).toBe('Andromeda Galaxy'); expect((await all(f, 'Milky Way')).hits[0]!.where).toMatchObject({ galaxy: { scene: 'milky_way' } });
  });
  it('looks up saved galaxy and world names and reads the latest edited radius', async () => {
    const changes = new UniverseChanges({ seed: 1 });
    const finder = new Finder(sky, 1, undefined, undefined, changes);
    finder.move(look);
    const { where } = (await all(finder, 'planet', { max: 1 })).hits[0]!;
    const at = { galaxy: HOME, star: where.star!, body: where.body! };
    changes.set({ galaxy: HOME }, 'name', 'Veiled shore');
    changes.set(at, 'name', 'Glass well');
    changes.set(at, 'radius', 2 * EARTH_M);
    expect((await all(finder, 'Veiled shore')).hits[0]).toMatchObject({ name: 'Veiled shore' });
    expect((await all(finder, 'Glass well')).hits[0]).toMatchObject({ name: 'Glass well', earths: 2, where });
    changes.set(at, 'radius', 3 * EARTH_M);
    expect(finder.about(where)).toMatchObject({ earths: 3 });
    changes.unset(at, 'name');
    expect((await all(finder, 'Glass well')).hits).toEqual([]);
  });
  it('counts kinds as a look at each finds them, and stops for a question', async () => {
    const bodies = stars.flatMap(s => makeSystem(specOf(s)).bodies), n = (await f.count(['ocean world', 'moon', 'ringed planet']))!;
    expect(n).toEqual({ of: 400, counts: [bodies.filter(b => b.kind === 'planet' && worldKind(b) === 'ocean world').length, bodies.filter(b => b.kind === 'moon').length, bodies.filter(b => b.kind === 'planet' && b.ring).length] });
    const kinds = ['spiral', 'elliptical', 'lenticular', 'irregular', 'merger', 'compact galaxy'], g = (await f.count(['galaxy', ...kinds]))!; expect(g.counts[0]).toBe(g.of); expect(g.counts.slice(1).reduce((a, b) => a + b)).toBe(g.of); expect(g.of).toBeGreaterThan(20);
    expect(await f.count(['ocean world', 'spiral'])).toBeNull(); expect(await new Finder(null).count(['ocean world'])).toBeNull(); const no = new AbortController(); no.abort(); expect(await f.count(['ocean world'], no.signal)).toBeNull();
  });
  it('a star that is not at hand: its galaxy, and says so', async () => { const far = new Finder(sky); far.move({ ...look, stars: [] }); const r = await all(far, 'UnS ' + f.about({ galaxy: HOME, star: stars[0]! })!.number!.slice(4)); expect(r.notes[0]).toContain('No such star was found'); expect(r.hits[0]!.where).toEqual({ galaxy: HOME }); });
  it('says why there is nothing, without a place, stars or sense', async () => {
    const empty = new Finder(null); expect((await all(empty, 'nearest planet')).notes[0]).toContain('No stars'); expect((await all(empty, 'biggest galaxy')).notes[0]).toContain('no place'); expect((await all(f, 'xyzzy plugh')).notes).toEqual(['Nothing found']); expect((await all(f, '')).hits).toEqual([]);
  });
  it('ends at its count and its time, stops when told, and drops stars that are not sound', async () => {
    expect((await all(f, 'moon', { max: 4 })).hits.length).toBe(4); expect((await all(f, 'planet', { max: 1e9 })).hits.length).toBeLessThanOrEqual(LIMITS.results);
    const limited = new Finder(openCatalogue({ seed: 3 }));
    expect((await all(limited, 'hottest planet', { time: 1 })).hits).toEqual([]);
    limited.move(look);
    const systems = vi.spyOn(limited, 'system');
    let ms = 0;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => ms++);
    try {
      const answer = await all(limited, 'hottest planet', { time: 1 });
      expect(answer.hits).toEqual([]);
      expect(systems).not.toHaveBeenCalled();
      expect(answer.notes).toEqual(['Stopped after 0 s']);
    } finally { clock.mockRestore(); systems.mockRestore(); }
    const stop = new AbortController(); let n = 0; for await (const _ of f.ask('planet', { signal: stop.signal })) { if (++n === 2) stop.abort(); } expect(n).toBe(2);
    const g = new Finder(null); g.move({ ...look, galaxy: { scene: 'spiral', seed: 1 }, stars: [{ ...stars[0]!, age: NaN }, { ...stars[1]!, seed: -4 }, { ...stars[2]!, at: [1, 2] as unknown as Vector3 }, stars[3]!] }); expect((await all(g, 'star')).notes[0]).toMatch(/Among the 1 /);
  });
  it('through the worker\'s messages, a new question ends the old', async () => {
    const port: Port = { onmessage: null, postMessage(m) { void answer(structuredClone(m) as ToSearch); } }, answer = serveSearch((m: FromSearch) => { const c = structuredClone(m); setTimeout(() => port.onmessage?.({ data: c }), 0); });
    const c = new SearchClient(port); c.move(look); const first = c.ask('planet'); expect(isHit((await first.next()).value as Hit)).toBe(true);
    const got: (Hit | Told)[] = []; for await (const h of c.ask('comet', { max: 2 })) got.push(h); expect(got.filter(isHit).map(h => h.kind)).toEqual(['comet', 'comet']);
    let left = 0; for await (const _ of first) left++; expect(left).toBeLessThan(LIMITS.results); expect((await c.about({ galaxy: HOME }))!.number).toMatch(/^UnG/); expect(await c.about({ galaxy: { ...HOME, path: [63] } })).toBeNull();
  });
  it('opens and refreshes a search worker with the visit’s saved names', async () => {
    const changes = new UniverseChanges({ seed: 1 });
    changes.set({ galaxy: HOME }, 'name', 'Glass shore');
    const answer = serveSearch(data => port.onmessage?.({ data: structuredClone(data) }));
    const port: Port = { onmessage: null, postMessage: message => { void answer(structuredClone(message) as ToSearch); } };
    const client = new SearchClient(port, 1, changes);
    expect(await client.about({ galaxy: HOME })).toMatchObject({ name: 'Glass shore' });
    changes.set({ galaxy: HOME }, 'name', 'Veiled shore');
    expect(await client.about({ galaxy: HOME })).toMatchObject({ name: 'Veiled shore' });
    client.close();
  });
  it('search uses the visited time and resolves equal distances independently of arrival order', () => {
    const a: StarAt = { seed: 5, at: [1, 0, 0], in: [1, 0, 0, 0, 1], light: 1, age: 2, metals: 0 };
    const b: StarAt = { ...a, age: 4, in: [1, 0, 0, 0, 2] };
    const f = new Finder(null), t = steps(-1e9 * YEAR_S), l: Look = { galaxy: HOME, at: [0, 0, 0], unitPc: 4700, stars: [], now: nowIn(NONE, t) };
    f.move({ ...l, stars: [b, a] }); const first = f.atHand();
    expect(f.now).toEqual(nowIn(NONE, t));
    f.move({ ...l, stars: [a, b] }); expect(f.atHand()).toEqual(first);
  });
});

it('tells a failed distant lookup apart from a missing star', async () => {
  const finder = new Finder(sky, 1, async () => { throw Error('offline'); });
  finder.move({ ...look, stars: [] });
  const number = finder.about({ galaxy: HOME, star: stars[0]! })!.number!;
  expect((await all(finder, number)).notes).toEqual([expect.stringContaining('offline')]);
});

it('reports a damaged catalogue when looking up a galaxy', async () => {
  const { workerFaults } = await import('../../../src/core/workers/spawn');
  const finder = new Finder({ hosts: sky.hosts.bind(sky), around: sky.around.bind(sky), recordNow() { throw Error('bad record'); } });
  expect(finder.about({ galaxy: HOME })).toBeNull();
  expect(workerFaults).toContain('Could not look up this galaxy. Error: bad record');
});
