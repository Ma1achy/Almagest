import { valueOf } from '../../names/value';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { childOf, inSpace, wideChild } from '../../../../src/core/random/chain';
import { galaxyScene } from '../../../../src/session/galaxy/scene';
import { deadBeside, held, starOf } from '../../../../src/session/galaxy/star';
import { HOME, STARTS } from '../../../../src/session/universe';
import scenes from '../../../../src/universe/scenes.json';
import type { Address, Wish } from '../../../../src/universe/interface';
import { StarField } from '../../../../src/search/distance/far';
import { Finder } from '../../../../src/search/find/match';
import { specOf } from '../../../../src/search/find/spec';
import { numberOf } from '../../../../src/names/number';
import { packStar, unpackStar } from '../../../../src/names/saving/pack';
import { drawnSeed, galaxySeed, placeOf, starPlace, starSeed, wordOf, type StarPlace } from '../../../../src/universe/address/index';
import { keyOf, openCatalogue } from '../../../../src/universe/catalogue/index';
import { defaultCosmology } from '../../../../src/core/physics/cosmology';
import { makeSystem } from '../../../../src/universe/systems/make';
import type { StarAt } from '../../../../src/names/place/where';
import type { Galaxy } from '../../../../src/universe/census/galaxy';
import { STELLAR_POINT_FLOATS as N, Word } from '../../../../src/makers/cosmos/galaxy/types';

const cosmos = defaultCosmology();

const sum = (x: unknown) => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16);
const sky = openCatalogue({ seed: 1 }), galaxy = galaxySeed(1, HOME), record = valueOf(sky.recordNow(HOME, cosmos.etaNowMpc)).galaxy as Galaxy;
const field = (tier: 'laptop_32k' | 'desktop_96k' | 'ultra_180k') => new StarField(galaxyScene(record, drawnSeed(1, HOME), tier), galaxy);
const all = { laptop: field('laptop_32k'), desktop: field('desktop_96k'), ultra: field('ultra_180k') };
const places: StarPlace[] = [[0, 0, 0, 0, 5], [0, 0, 0, 0, 77], [0, 0, 0, 0, 9000], [0, 0, 0, 0, 10999]];
for (const [level, x, y, z] of [[3, 5, 0, 0], [6, 40, 3, 0], [9, 300, 20, 0], [12, 2500, 100, 1], [15, 20000, 900, 2]] as const) for (let n = 0; n < 4; n++) places.push([level, x, y, z, n]);

describe('one address from the universe to a moon', () => {
  it('a star is the same at every quality setting, to the last bit', () => {
    let there = 0;
    for (const p of places) { const a = all.desktop.star(p); if (a) there++; expect(all.laptop.star(p), String(p)).toEqual(a); expect(all.ultra.star(p), String(p)).toEqual(a); if (a) expect(all.ultra.star(a.in!)).toEqual(a); }
    expect(there).toBeGreaterThan(12);
  });
  it('the setting says only how many of the brightest are drawn, and their light over those', () => {
    const lights = Object.values(all).map(f => { const b = (f as unknown as { bright: Float32Array }).bright, w = new Uint32Array(b.buffer, b.byteOffset, b.length), out = new Map<number, number>(); for (let o = 0; o < b.length; o += N) out.set(w[o + Word.seed_id]!, held(b, w, o).light); return out; });
    expect(lights[0]!.size).toBeLessThan(lights[1]!.size); expect(lights[1]!.size).toBeLessThan(lights[2]!.size);
    for (const few of lights.slice(0, 2)) for (const [id, l] of few) expect(lights[2]!.get(id)).toBe(l);
  });
  it('by its word, its seed, its number: always the same place', () => {
    for (const p of places) { const s = all.desktop.star(p); if (!s) continue; expect(starPlace(wordOf(p), s.at)).toEqual(p); expect(placeOf(galaxy, s.seed, s.at)).toEqual(p); expect(unpackStar(packStar(p))).toEqual({ ok: true, value: p }); }
    expect(placeOf(galaxy, 12345, [1, 0, 0])).toBeNull();
  });
  it('Find leads to a moon of a star in a galaxy nobody is in, by its number alone, whatever was asked before', async () => {
    const s = places.map(p => all.desktop.star(p)).find((s): s is StarAt => !!s && makeSystem(specOf(s)).bodies.some(b => b.kind === 'moon'))!, moon = makeSystem(specOf(s)).bodies.find(b => b.kind === 'moon')!, number = numberOf({ galaxy: HOME, star: s, body: moon.id })!;
    const f = new Finder(sky, 1, async (g, p) => JSON.stringify(g) === JSON.stringify(HOME) ? all.laptop.star(p) : null), hits = []; for await (const h of f.ask(number)) hits.push(h);
    expect(hits[0]).toMatchObject({ number, where: { galaxy: HOME, star: s, body: moon.id } });
    const again = 'where' in hits[0]! ? makeSystem(specOf(hits[0].where.star!)).bodies.find(b => b.id === moon.id) : null; expect(again).toEqual(moon);
  });
  it('the numbers stay: a process of its own finds what this one was told', () => {
    const list = places.map(p => all.desktop.star(p)).filter((s): s is StarAt => !!s); console.log('SUMS', sum([...list].reverse().map(s => makeSystem(specOf(s))).reverse()), sum(list));
    expect(sum([...list].reverse().map(s => makeSystem(specOf(s))).reverse())).toBe(sum(list.map(s => makeSystem(specOf(s)))));
  });
  it('dead stars lie beside the living: as many as a volume near the Sun holds, more where all stars are old', () => {
    const near = (age: number) => { let n = 0; for (let i = 0; i < 4000; i++) { const p: StarPlace = [9, i, 7, 0, i % 200]; if (deadBeside(galaxy, { seed: starSeed(galaxy, p), at: [0, 0, 0], light: 1, age, metals: 0, in: p })) n++; } return n / 4000; };
    const [young, mid, old] = [near(.1), near(5), near(12)]; console.log('DEAD', young, mid, old); expect(young).toBe(mid); expect(mid).toBeGreaterThan(.1); expect(mid).toBeLessThan(.22); expect(old).toBeGreaterThan(1.3 * mid); expect(old).toBeLessThan(.4);
  });
  it('draws every galaxy from its full address, including named scenes and starting places', async () => {
    const led: Address[] = scenes.flatMap(s => 'at' in s && s.at ? [s.at as Address] : []); let begins = 0;
    for (const w of Object.values(STARTS)) { const a = valueOf(await sky.pick(structuredClone(w) as unknown as Wish)); if (a) { begins++; led.push(a); } }
    expect(begins).toBe(5);
    for (const a of led) {
      const halo = inSpace(childOf(1, 'universe'), 'group', a.level, ...a.cell, a.path[0]);
      const slots = [0, ...a.path.slice(1)];
      const parent = slots.slice(0, -1).reduce((seed, slot) => childOf(seed, 'galaxy', slot), halo);
      expect(drawnSeed(1, a), keyOf(a)).toBe(wideChild(parent, 'galaxy', slots.at(-1)));
      expect(drawnSeed(1, a) % 2 ** 32).toBe(galaxySeed(1, a));
    }
    const cells = Array.from({ length: 3000 }, (_, i): Address => ({ level: 10, cell: [i, 5, 7], path: [0] })), seeds = cells.map(a => drawnSeed(1, a)); expect(new Set(seeds.map(x => x % 4294967296)).size).toBe(3000); expect(Math.max(...seeds)).toBeGreaterThan(2 ** 52);
    seeds.forEach((x, i) => { expect(Number.isSafeInteger(x)).toBe(true); expect(x % 4294967296).toBe(galaxySeed(1, cells[i]!)); });
    const far = { ...HOME, path: [...HOME.path, 16777216] }; expect(drawnSeed(1, far) % 4294967296).toBe(galaxySeed(1, far)); expect(drawnSeed(2, HOME)).not.toBe(drawnSeed(1, HOME));
  });
  it('a galaxy with so long a seed is made whole, and its stars are found again', () => {
    const at: Address = { level: 10, cell: [219, 449, 222], path: [0] }, own = drawnSeed(1, at); expect(own).toBeGreaterThan(2 ** 32); const g = galaxySeed(1, at), f = new StarField(galaxyScene(record, own), g), b = (f as unknown as { bright: Float32Array }).bright; expect(b.length / N).toBeGreaterThan(10000); expect(b.every(Number.isFinite)).toBe(true);
    const s = f.star([0, 0, 0, 0, 77])!; expect(s.seed).toBe(starSeed(g, s.in!)); expect(s.at).not.toEqual(all.desktop.star([0, 0, 0, 0, 77])!.at);
  });
  it('a universe has its own', () => { expect(galaxySeed(2, HOME)).not.toBe(galaxy); expect(galaxySeed(1, { ...HOME, path: [...HOME.path, 16777216] })).not.toBe(galaxy); expect(starOf(1, null, { word: 200003, at: [0, 0, 0], light: 1, age: 1, metals: 0 }).in).toEqual([0, 0, 0, 0, 3]); });
});
