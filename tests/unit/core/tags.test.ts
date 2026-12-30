import { valueOf } from '../names/value';
import { describe, expect, it, vi } from 'vitest';
import { type Vector3 } from '../../../src/names/place/where';
import type { Galaxy } from '../../../src/universe/census/galaxy';
import { datedHome } from '../makers/built/space-works/home';
import { craftAt, datedCraftAt } from '../../../src/search/catalogue/craft';
import { FarStars } from '../../../src/search/distance/far';
import { Finder } from '../../../src/search/find/match';
import { answers, readTags, sortsFor, TAG_WORDS, Tagged, type Asked, type Found, type Reach } from '../../../src/search/tagged';
import { SearchClient, type Port } from '../../../src/search/client';
import { serveSearch, type FromSearch, type ToSearch } from '../../../src/search/service';
import { HOME } from '../../../src/session/universe';
import { commonIn, LAWS, type Common } from '../../../src/universe/common';
import { nowIn } from '../../../src/universe/time/now';
import { FAMILIES, MEASURES, openIn, tagOf, TAGS, tagsOf, thingsIn, type Thing } from '../../../src/search/catalogue/tags';
import { ALL, finder as f, look, on, run, sky, stars, tagged as g } from './catalogue';

function* galaxySample(how: Common, most: number): Generator<Thing> {
  const eta = nowIn(how).eta;
  for (const address of sky.search({ eta, logStars: [7, 12.5], reach: 90 }, look.place!, most)) {
    const { galaxy } = valueOf(sky.recordNow(address, eta));
    yield { of: 'galaxy', galaxy: galaxy as Galaxy };
  }
}

describe('the table', () => {
  it('each tag finds something in one universe or another', async () => {
    const unseen = new Set(TAGS);
    const galaxyTags = TAGS.filter(tag => tag.of.includes('galaxy'));
    const systemTags = TAGS.filter(tag => tag.of.some(kind => kind !== 'galaxy' && kind !== 'nebula'));
    const waiting = (tags: typeof TAGS) => tags.some(tag => unseen.has(tag));
    const see = (thing: Thing) => {
      for (const tag of unseen) if (tag.test(thing)) unseen.delete(tag);
    };
    const changed = commonIn({ ...ALL, metals: LAWS.metals.most, planets: LAWS.planets.most });
    for (const how of [ALL, changed]) {
      if (!waiting(systemTags)) break;
      const catalogue = how === ALL ? f : new Finder(sky);
      if (how !== ALL) catalogue.move({ ...look, how });
      for (const star of catalogue.atHand()) {
        for (const thing of thingsIn(catalogue.system(star), how)) see(thing);
        if (!waiting(systemTags)) break;
      }
    }
    const { system, address, moment, take, universe } = await datedHome();
    const stations = valueOf(await craftAt(take, { address, moment }));
    for (const thing of thingsIn(system, universe.how, stations)) see(thing);
    for (const sight of look.sights!) see({ of: 'nebula', sight });
    for (const how of [ALL, commonIn({ began: 2 })]) {
      if (!waiting(galaxyTags)) break;
      for (const galaxy of galaxySample(how, 1500)) {
        see(galaxy);
        if (!waiting(galaxyTags)) break;
      }
    }
    expect([...unseen].map(tag => tag.id)).toEqual([]);
  });
  it('has one name for each, in a family that is told, and says what waits for a setting', () => {
    expect(new Set(TAGS.map(t => t.id)).size).toBe(TAGS.length); expect(new Set(TAGS.map(t => t.word)).size).toBe(TAGS.length); for (const t of TAGS) { expect(FAMILIES.some(x => x.id === t.family)).toBe(true); expect(t.of.length).toBeGreaterThan(0); expect(tagOf(t.id)).toBe(t); }
    const none = commonIn({}); expect(TAGS.filter(t => !openIn(t, none)).map(t => t.need)).toEqual(TAGS.filter(t => t.need).map(t => t.need)); for (const s of f.atHand().slice(0, 400)) for (const x of thingsIn(f.system(s), none)) for (const t of tagsOf(x)) expect(tagOf(t.id)!.need).toBeUndefined();
  });
  it('numbers are read only of what has them, and lie on their sliders but for a few', () => {
    const all = f.atHand().slice(0, 1000).flatMap(star => thingsIn(f.system(star), ALL));
    all.push(...galaxySample(ALL, 300));
    for (const measure of MEASURES) {
      const values = all.filter(thing => measure.of.includes(thing.of)).map(thing => measure.read(thing)).filter(value => value !== null);
      expect(values.length, measure.id).toBeGreaterThan(100);
      expect(values.every(Number.isFinite), measure.id).toBe(true);
      const outside = values.filter(value => value < measure.least || value > measure.most);
      expect(outside.length / values.length, measure.id).toBeLessThan(.3);
      expect(measure.read({ of: 'comet' } as Thing), measure.id).toBeNull();
    }
  });
});
describe('the search', () => {
  it('keeps to its numbers, and to how far it may go', async () => {
    const q: Asked = { ...on('planet'), ranges: { warmth: [273, 303], distance: [0, 15] } }, { found, reach } = await run(q); expect(found.length).toBeGreaterThan(5); expect(found.every(x => x.facts.warmth! >= 273 && x.facts.warmth! <= 303 && x.distance! <= 15)).toBe(true); expect(reach!.pc).toBeLessThanOrEqual(15); expect(reach!.stars).toBeLessThan(stars.length);
    expect((await run({ tags: [], ranges: { gravity: [.9, 1.1] } }, 5)).found.every(x => x.of === 'world')).toBe(true); expect((await run({ tags: [] })).found).toEqual([]);
  });
  it('looks only where something can answer', async () => {
    expect([...sortsFor(on('barred'))]).toEqual(['galaxy']);
    expect([...sortsFor(on('barred', 'rings'))]).toEqual([]);
    expect([...sortsFor(on('two-suns'))]).toEqual(['system', 'star', 'world', 'comet']);
    expect(await run(on('barred', 'rings'))).toMatchObject({ found: [], reach: { done: true, stars: 0, galaxies: 0 } });
  });
  it('says what may be there and is not sure, and never a finds-of-a-kind', async () => { const l = (await run(on('alien'), 5)).found; expect(l).toHaveLength(5); for (const x of l) { expect(x.may).toEqual(['alien']); expect(x.facts.land).toBeDefined(); } expect(JSON.stringify((await run(on('planet'), 200)).found)).not.toMatch(/find/); });
  it('counts what each tag would show, and which one leaves nothing', async () => {
    const go = async (q: Asked) => { const o = g.open(q); let v = await o.next(); while (!v.done) v = await o.next(); return v.value; }, near = f.atHand().slice(0, 300).flatMap(star => thingsIn(f.system(star), ALL)), a = await go(on('planet')); expect(a.more).toBe(true); expect(a.total).toBe(near.filter(x => answers(on('planet'), x)).length);
    for (const id of ['rings', 'moons', 'hot', 'two-suns', 'moon']) expect(a.tags.find(t => t.id === id)?.count ?? 0, id).toBe(near.filter(x => tagsOf(x).some(t => t.id === id) && answers(on('planet', id), x)).length);
    const none = await go(on('comet', 'rings')); expect(none.total).toBe(0); expect(none.without.map(w => w.id)).toEqual(['comet', 'rings']); expect(none.without.every(w => w.count > 0)).toBe(true);
  });
  it('reads the requested date for orbital tags and preserves a missing provider', async () => {
    const { system, take, missing, address, early, moment, universe } = await datedHome();
    const finder = new Finder(sky);
    const conventional = vi.spyOn(finder, 'system');
    const read = async (at: bigint, source: typeof take) => {
      finder.move({ ...look, stars: stars.slice(0, 1), how: universe.how, moment: at });
      const tagged = new Tagged(finder, request => datedCraftAt(source, { address, moment: request.moment! }));
      const rows = [];
      for await (const row of tagged.find(on('station'))) if (row && ('id' in row || 'fault' in row)) rows.push(row);
      return rows;
    };
    expect(await read(early, take)).toEqual([]);
    const later = await read(moment, take);
    const standing = valueOf(await craftAt(take, { address, moment }));
    const addresses = system.bodies.flatMap(body => standing
      .filter(({ station }) => station.record.placement.hostBodyId === body.id)
      .map(({ station }) => station.record.address));
    expect(later.map(row => 'id' in row && row.id)).toEqual(addresses);
    expect(await read(moment, missing)).toEqual([{ fault: { kind: 'not-in-yet', face: 'peoples', asker: 'space-works' } }]);
    expect(conventional).not.toHaveBeenCalled();
  });

  it('goes through the worker, the first at once, and ends when told', async () => {
    let answer: ((m: ToSearch) => Promise<void>) | undefined; const port: Port = { onmessage: null, postMessage: m => { queueMicrotask(() => { answer!(m as ToSearch).catch(() => undefined); }); } }; const sent: FromSearch[] = []; answer = serveSearch(m => { sent.push(m); port.onmessage?.({ data: m }); });
    const c = new SearchClient(port, 1); c.move({ ...look, stars: stars.slice(0, 600) }); const got: Found[] = []; let reach: Reach | undefined; for await (const x of c.find(on('planet', 'rings'), { max: 30 })) if ('reach' in x) reach = x.reach; else got.push(x);
    expect(got).toHaveLength(30); expect(new Set(got.map(x => x.id)).size).toBe(30); expect(sent.find(m => m.found?.length)!.found).toHaveLength(1); void reach; expect((await c.open(on('planet')))!.total).toBeGreaterThan(100);
    let n = 0; for await (const x of c.find(on('comet'), { max: 1e4 })) if (!('reach' in x) && ++n >= 3) break; expect(n).toBe(3); expect((await c.open(on('moon')))!.total).toBeGreaterThan(10); c.close();
  });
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
    const all = new FarStars(sky, 1, ALL), at: Vector3 = [1.6, .3, .01], rings = [0, 1, 2, 3].map(k => all.ring(HOME, at, k)!), again = new FarStars(sky, 1, ALL).ring(HOME, at, 2)!; expect(again).toEqual(rings[2]); const seeds = rings.flat().map(s => s.seed); expect(new Set(seeds).size).toBe(seeds.length); expect(seeds.length).toBeGreaterThan(2000);
    for (const s of rings[1]!.filter((_, i) => i % 400 === 0)) expect(all.star(HOME, s.in!)).toEqual(s);
    let answer: ((m: ToSearch) => Promise<void>) | undefined;
    const port: Port = { onmessage: null, postMessage: m => { queueMicrotask(() => { answer!(m as ToSearch).catch(() => undefined); }); } };
    answer = serveSearch(m => port.onmessage?.({ data: m }), async (visit, ring) => {
      expect(visit.galaxy).toEqual(HOME);
      expect(visit.at).toEqual(at);
      return ring < 3 ? rings[ring]! : null;
    });
    const c = new SearchClient(port, 1), near = rings[0]!.slice(0, 50); c.move({ ...look, at, stars: near }); const got: Found[] = []; let reach: Reach | undefined; for await (const x of c.find(on('planet', 'seas'), { max: 1e4 })) if ('reach' in x) reach = x.reach; else got.push(x);
    expect(new Set(got.map(x => x.id)).size).toBe(got.length); expect(got.length).toBeGreaterThan(20); expect(reach!.done).toBe(true); expect(reach!.whole).toBeGreaterThan(0); expect(reach!.stars).toBe(new Set(rings.slice(0, 3).flat().map(s => s.seed)).size); expect(got.some(x => !near.some(s => s.seed === x.where!.star!.seed))).toBe(true);
    for await (const x of c.find({ ...on('planet'), ranges: { distance: [0, .6] } }, { max: 1e4 })) if (!('reach' in x)) expect(x.distance!).toBeLessThanOrEqual(.6); else reach = x.reach; expect(reach!.done).toBe(true); c.close();
  });
});
