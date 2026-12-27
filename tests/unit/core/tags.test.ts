/** Tags (universe/catalogue/tags.ts) and the search behind them (search/tagged.ts): each finds something, and the search says what asking each thing by itself says. */
import { beforeAll, describe, expect, it } from 'vitest';
import { draw } from '../../../src/core/chain';
import { sights } from '../../../src/names/place/sights';
import { galaxyKey, starKey, type StarAt, type V3 } from '../../../src/names/place/where';
import type { Galaxy } from '../../../src/universe/census/galaxy';
import { generateProceduralSplats } from '../../../src/makers/galaxy/presets/procedural/index';
import { FarStars } from '../../../src/search/far';
import { Finder, type Look } from '../../../src/search/find';
import { answers, readTags, sortsFor, TAG_WORDS, Tagged, type Asked, type Found, type Reach } from '../../../src/search/tagged';
import { SearchClient, serveSearch, type FromSearch, type Port, type ToSearch } from '../../../src/search/worker';
import { galaxyScene } from '../../../src/session/galaxy/scene';
import { HOME } from '../../../src/session/universe';
import { drawnSeed } from '../../../src/universe/address/index';
import { openCatalogue } from '../../../src/universe/catalogue/index';
import { commonIn, LAWS } from '../../../src/universe/common';
import { nowIn } from '../../../src/universe/time/now';
import { BORN } from '../../../src/universe/systems/stars/remnant';
import { FAMILIES, groupOf, MEASURES, openIn, tagOf, TAGS, tagsOf, thingsIn, type Thing } from '../../../src/universe/catalogue/tags';

const ALL = { imagined: 1, peoples: 1 }, sky = openCatalogue({ seed: 1 });
/** Stars as a disc has them, one in forty dead and alone. */
const stars: StarAt[] = Array.from({ length: 4000 }, (_, i) => { const u = (k: string) => draw(i + 1, `t.${k}`); return { in: [9, i, 3, 0, 5] as const, seed: 9e6 + i, at: [0, 1, 2].map(k => (draw(i, 't.at', k) - .5) * .02) as V3, light: 10 ** (-2.5 + 5 * u('l') ** 2), age: .3 + 10 * u('a'), metals: -.2, crowd: 8, ...i % 40 === 0 && { dead: BORN[Math.floor(255 * u('dead'))]! } }; });
let look: Look, f: Finder, g: Tagged;
beforeAll(() => {
  const { place, galaxy } = sky.recordNow(HOME, nowIn(ALL).eta), data = generateProceduralSplats(galaxyScene(galaxy as Galaxy, drawnSeed(1, HOME), 'laptop_32k'));
  look = { galaxy: HOME, place, at: [0, 0, 0], unitPc: 4700, stars, how: ALL, sights: sights(data.structureCtx, 4700) }; f = new Finder(sky); f.move(look); g = new Tagged(f);
}, 240000);
const run = (q: Asked, most = Infinity) => { const found: Found[] = []; let reach: Reach | undefined; for (const x of g.find(q)) { if (x && 'id' in x) { found.push(x); if (found.length >= most) break; } else if (x) reach = x; } return { found, reach }; };
const on = (...ids: string[]): Asked => ({ tags: ids.map(id => id[0] === '!' ? { id: id.slice(1), not: true } : { id }) });

describe('the table', () => {
  it('each tag finds something in one universe or another', () => {
    const had = new Set<string>(), see = (x: Thing) => { for (const t of tagsOf(x)) had.add(t.id); };
    for (const how of [ALL, commonIn({ ...ALL, metals: LAWS.metals.most, planets: LAWS.planets.most })]) {
      const finder = new Finder(sky);
      finder.move({ ...look, how });
      for (const star of finder.atHand()) for (const thing of thingsIn(finder.system(star), how)) see(thing);
    }
    for (const sight of look.sights!) see({ of: 'nebula', sight });
    // Galaxies of today and of a universe two billion years old.
    for (const how of [ALL, commonIn({ began: 2 })]) { const eta = nowIn(how).eta; for (const at of sky.search({ eta, logStars: [7, 12.5], reach: 90 }, look.place!, 1500)) see({ of: 'galaxy', galaxy: sky.recordNow(at, eta).galaxy as Galaxy }); }
    expect(TAGS.filter(t => !had.has(t.id)).map(t => t.id)).toEqual([]);
  }, 600000);
  it('has one name for each, in a family that is told, and says what waits for a setting', () => {
    expect(new Set(TAGS.map(t => t.id)).size).toBe(TAGS.length); expect(new Set(TAGS.map(t => t.word)).size).toBe(TAGS.length); for (const t of TAGS) { expect(FAMILIES.some(x => x.id === t.family)).toBe(true); expect(t.of.length).toBeGreaterThan(0); expect(tagOf(t.id)).toBe(t); }
    const none = commonIn({}); expect(TAGS.filter(t => !openIn(t, none)).map(t => t.need)).toEqual(TAGS.filter(t => t.need).map(t => t.need)); for (const s of f.atHand().slice(0, 400)) for (const x of thingsIn(f.system(s), none)) for (const t of tagsOf(x)) expect(tagOf(t.id)!.need).toBeUndefined();
  });
  it('numbers are read only of what has them, and lie on their sliders but for a few', () => {
    const all = f.atHand().slice(0, 1000).flatMap(s => thingsIn(f.system(s), ALL)); for (const m of MEASURES.filter(m => m.id !== 'stars')) { const v = all.filter(x => m.of.includes(x.of)).map(x => m.read(x)).filter((n): n is number => n !== null); expect(v.length, m.id).toBeGreaterThan(100); expect(v.every(Number.isFinite)).toBe(true); expect(v.filter(n => n < m.least || n > m.most).length / v.length, m.id).toBeLessThan(.3); expect(m.read({ of: 'comet' } as Thing)).toBeNull(); }
  });
});
describe('the search', () => {
  const sample = () => f.atHand().map(s => ({ s, all: thingsIn(f.system(s), ALL) }));
  let population: ReturnType<typeof sample>;
  const things = () => population ??= sample();
  const idOf = (star: StarAt, x: Thing) => {
    const system = galaxyKey(look.galaxy) + '/' + starKey(star) + '/';
    if (x.of === 'system') return system;
    if (x.of === 'craft') return system + x.body.id + '/' + x.craft.kind + '/' + x.craft.seed;
    return 'body' in x ? system + x.body.id : '';
  };
  it.each([['planet', 'rings', 'two-suns'], ['planet', 'rings', 'moons', '!cold'], ['moon', 'icy'], ['plants', 'mild', 'planet'], ['hot', 'mild', 'planet', 'heavy-pull'], ['black-hole'], ['station'], ['system', 'many-suns'], ['red-dwarf', 'giant-star', 'planets'], ['!planet', 'world-that-is-not', 'volcanoes'], ['alien', '!plants']])('for %s %s %s %s finds what asking each thing by itself finds, nearest first', (...ids) => {
    const q = on(...ids.filter(Boolean) as string[]), want = things().flatMap(({ s, all }) => all.filter(x => { const has = new Map(tagsOf(x).map(t => [t.id, t.may])), groups = new Map<string, boolean>(); for (const { id, not } of q.tags) { const t = tagOf(id); if (!t) continue; if (not) { if (has.has(id)) return false; } else groups.set(groupOf(t), !!groups.get(groupOf(t)) || has.has(id)); } return [...groups.values()].every(Boolean); }).map(x => idOf(s, x)));
    const { found, reach } = run(q); expect(found.filter(x => !x.sight && x.of !== 'galaxy').map(x => x.id)).toEqual(want); expect(reach!.done).toBe(true); expect(run(q).found).toEqual(found); const d = found.filter(x => x.of !== 'galaxy' && !x.sight).map(x => x.distance!); expect(d).toEqual([...d].sort((a, b) => a - b));
  }, 240000);
  it('keeps to its numbers, and to how far it may go', () => {
    const q: Asked = { ...on('planet'), ranges: { warmth: [273, 303], distance: [0, 15] } }, { found, reach } = run(q); expect(found.length).toBeGreaterThan(5); expect(found.every(x => x.facts.warmth! >= 273 && x.facts.warmth! <= 303 && x.distance! <= 15)).toBe(true); expect(reach!.pc).toBeLessThanOrEqual(15); expect(reach!.stars).toBeLessThan(stars.length);
    expect(run({ tags: [], ranges: { gravity: [.9, 1.1] } }, 5).found.every(x => x.of === 'world')).toBe(true); expect(run({ tags: [] }).found).toEqual([]);
  });
  it('looks only where something can answer', () => {
    expect([...sortsFor(on('barred'))]).toEqual(['galaxy']);
    expect([...sortsFor(on('barred', 'rings'))]).toEqual([]);
    expect([...sortsFor(on('two-suns'))]).toEqual(['system', 'star', 'world', 'comet']);
    expect(run(on('barred', 'rings'))).toMatchObject({ found: [], reach: { done: true, stars: 0, galaxies: 0 } });
  });
  it('says what may be there and is not sure, and never a finds-of-a-kind', () => { const l = run(on('alien'), 5).found; expect(l).toHaveLength(5); for (const x of l) { expect(x.may).toEqual(['alien']); expect(x.facts.land).toBeDefined(); } expect(JSON.stringify(run(on('planet'), 200).found)).not.toMatch(/find/); });
  it('counts what each tag would show, and which one leaves nothing', () => {
    const go = (q: Asked) => { const o = g.open(q); let v = o.next(); while (!v.done) v = o.next(); return v.value; }, near = things().slice(0, 300).flatMap(x => x.all), a = go(on('planet')); expect(a.more).toBe(true); expect(a.total).toBe(near.filter(x => answers(on('planet'), x)).length);
    for (const id of ['rings', 'moons', 'hot', 'two-suns', 'moon']) expect(a.tags.find(t => t.id === id)?.count ?? 0, id).toBe(near.filter(x => tagsOf(x).some(t => t.id === id) && answers(on('planet', id), x)).length);
    const none = go(on('comet', 'rings')); expect(none.total).toBe(0); expect(none.without.map(w => w.id)).toEqual(['comet', 'rings']); expect(none.without.every(w => w.count > 0)).toBe(true);
  }, 240000);
  it('goes through the worker, the first at once, and ends when told', async () => {
    let answer: ((m: ToSearch) => Promise<void>) | undefined; const port: Port = { onmessage: null, postMessage: m => { queueMicrotask(() => { answer!(m as ToSearch).catch(() => undefined); }); } }; const sent: FromSearch[] = []; answer = serveSearch(m => { sent.push(m); port.onmessage?.({ data: m }); });
    const c = new SearchClient(port, 1); c.move({ ...look, stars: stars.slice(0, 600) }); const got: Found[] = []; let reach: Reach | undefined; for await (const x of c.find(on('planet', 'rings'), { max: 30 })) if ('reach' in x) reach = x.reach; else got.push(x);
    expect(got).toHaveLength(30); expect(new Set(got.map(x => x.id)).size).toBe(30); expect(sent.find(m => m.found?.length)!.found).toHaveLength(1); void reach; expect((await c.open(on('planet')))!.total).toBeGreaterThan(100);
    let n = 0; for await (const x of c.find(on('comet'), { max: 1e4 })) if (!('reach' in x) && ++n >= 3) break; expect(n).toBe(3); expect((await c.open(on('moon')))!.total).toBeGreaterThan(10); c.close();
  }, 120000);
});
describe('what is typed', () => {
  it('becomes tags where words are known, in the order they were said, and keeps the rest', () => {
    expect(readTags('icy moon with rings')).toEqual({ tags: [{ id: 'icy' }, { id: 'moon' }, { id: 'rings' }], rest: '' }); expect(readTags('Barred galaxies')).toEqual({ tags: [{ id: 'barred' }, { id: 'galaxy' }], rest: '' }); expect(readTags('red dwarfs without planets').tags).toEqual([{ id: 'red-dwarf' }, { id: 'planets', not: true }]);
    expect(readTags('no air').tags).toEqual([{ id: 'airless' }]); expect(readTags('ringed gas giant near Loronot')).toEqual({ tags: [{ id: 'rings' }, { id: 'gas-giant' }], rest: 'near loronot' }); expect(readTags('Loronot, Kepea')).toEqual({ tags: [], rest: 'loronot kepea' });
    for (const t of TAGS) for (const w of [t.word, ...t.also ?? []]) expect(readTags(w).tags.map(x => x.id), w).toContain(t.id); for (const bad of ['', '((((', 'a'.repeat(5000), '\u0000☃']) expect(() => readTags(bad)).not.toThrow(); expect(TAG_WORDS.has('giant')).toBe(true);
  });
});
describe('beyond the picture', () => {
  it('goes on ring by ring, each star once, the same from the same place, and says within what all were looked at', async () => {
    const all = new FarStars(sky, 1, ALL), at: V3 = [1.6, .3, .01], rings = [0, 1, 2, 3].map(k => all.ring(HOME, at, k)!), again = new FarStars(sky, 1, ALL).ring(HOME, at, 2)!; expect(again).toEqual(rings[2]); const seeds = rings.flat().map(s => s.seed); expect(new Set(seeds).size).toBe(seeds.length); expect(seeds.length).toBeGreaterThan(2000);
    // A star of a ring is the star its address leads to.
    for (const s of rings[1]!.filter((_, i) => i % 400 === 0)) expect(all.star(HOME, s.in!)).toEqual(s);
    let answer: ((m: ToSearch) => Promise<void>) | undefined; const port: Port = { onmessage: null, postMessage: m => { queueMicrotask(() => { answer!(m as ToSearch).catch(() => undefined); }); } }; answer = serveSearch(m => port.onmessage?.({ data: m }), async (l, k) => k < 3 ? all.ring(l.galaxy, l.at, k, l.params) : null);
    const c = new SearchClient(port, 1), near = rings[0]!.slice(0, 50); c.move({ ...look, at, stars: near }); const got: Found[] = []; let reach: Reach | undefined; for await (const x of c.find(on('planet', 'seas'), { max: 1e4 })) if ('reach' in x) reach = x.reach; else got.push(x);
    expect(new Set(got.map(x => x.id)).size).toBe(got.length); expect(got.length).toBeGreaterThan(20); expect(reach!.done).toBe(true); expect(reach!.whole).toBeGreaterThan(0); expect(reach!.stars).toBe(new Set(rings.slice(0, 3).flat().map(s => s.seed)).size); expect(got.some(x => !near.some(s => s.seed === x.where!.star!.seed))).toBe(true);
    for await (const x of c.find({ ...on('planet'), ranges: { distance: [0, .6] } }, { max: 1e4 })) if (!('reach' in x)) expect(x.distance!).toBeLessThanOrEqual(.6); else reach = x.reach; expect(reach!.done).toBe(true); c.close();
  }, 400000);
});
