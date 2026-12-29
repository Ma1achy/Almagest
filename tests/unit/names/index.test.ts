import { valueOf } from './value';
import { describe, expect, it } from 'vitest';
import { openCatalogue } from '../../../src/universe/catalogue';
import { defaultCosmology } from '../../../src/core/physics/cosmology';
import { makeSystem } from '../../../src/universe/systems/make';
import { addressRow } from '../../../src/universe/catalogue';
import { Namer } from '../../../src/names/name';
import { check, numberOf, readNumber } from '../../../src/names/number';
import { cellOf, packGalaxy, shellOf, SIGNS, unpackGalaxy } from '../../../src/names/saving/pack';
import { REAL } from '../../../src/names/saving/real';
import { why } from '../../../src/names/saving/refuse';
import { worldKind, type StarAt } from '../../../src/names/place/where';
import { specOf } from '../../../src/search/find/match';
import { SCENARIO_BY_ID } from '../../../src/makers/cosmos/galaxy/presets';
import { HOME } from '../../../src/session/universe';
import type { Address, Vec3 } from '../../../src/universe/interface';

const cosmos = defaultCosmology();

const sky = openCatalogue({ seed: 1 }), home = valueOf(sky.recordNow(HOME, cosmos.etaNowMpc)), clock = { etaNow: cosmos.etaNowMpc, s: 0, origin: { cell: [0, 0, 0] as Vec3, offset: [0, 0, 0] as Vec3 } };
const near = sky.around(home.place, 6, clock, 3e10), galaxies = Array.from({ length: near.count }, (_, i) => addressRow(near, i));
let q = 11; const rnd = () => (q = q * 48271 % 2147483647) / 2147483647;
const star = (seed: number, more: Partial<StarAt> = {}): StarAt => ({ seed, at: [1, 0, 0], light: 1, age: 4.5, metals: 0, ...more });
const scene = { scene: 'spiral', seed: 7 };

describe('numbers', () => {
  it('cells stand in one row and come back, near ones first', () => {
    for (let i = 0; i < 3000; i++) { const c = [0, 1, 2].map(() => Math.round((rnd() - .5) * 10 ** (1 + 6 * rnd()))) as Vec3; expect(cellOf(shellOf(c)).map(x => x + 0)).toEqual(c.map(x => x + 0)); }
    for (let n = 0n; n < 400n; n++) expect(shellOf(cellOf(n))).toBe(n);
  });
  it('a galaxy\'s number turns back into its address, with no list, however it is typed', () => {
    expect(galaxies.length).toBeGreaterThan(30);
    for (const a of galaxies) { const n = numberOf({ galaxy: a })!; expect(readNumber(n)).toEqual({ galaxy: a }); expect(readNumber(`  ${n.toLowerCase().replace(/0/g, 'o').replace(/ /g, '  ')} `)).toEqual({ galaxy: a }); expect(unpackGalaxy(packGalaxy(a))).toEqual({ ok: true, value: a }); }
    expect(new Set(galaxies.map(a => numberOf({ galaxy: a }))).size).toBe(galaxies.length);
  });
  it('a star\'s number holds its place in the galaxy and a body', () => {
    for (const at of [[0, 0, 0, 0, 0], [0, 0, 0, 0, 47999], [3, -2, 0, 1, 12], [15, -104857, 98000, -20000, 5000]] as const) for (const body of [undefined, 'A', 'A2', 'A2-c', 'AB12', 'Ad3', 'Bc1']) {
      expect(readNumber(numberOf({ galaxy: HOME, star: star(1, { in: at }), ...body ? { body } : {} })!)).toEqual({ galaxy: HOME, star: at, ...body ? { body } : {} });
    }
  });
  it('reads the same body number in any case, including dwarf, comet and moon letters', () => {
    const at = [3, -2, 0, 1, 12] as const;
    for (const body of ['AIL', 'AB12', 'Ad3', 'AD3', 'Bc1', 'BC1', 'A2-c']) {
      const number = numberOf({ galaxy: HOME, star: star(1, { in: at }), body })!;
      for (const spelling of [number.toLowerCase(), number.toUpperCase()]) {
        expect(readNumber(spelling), spelling).toEqual({ galaxy: HOME, star: at, body });
      }
    }
  });
  it('catches every wrong sign and every swap of neighbours', () => {
    const n = numberOf({ galaxy: HOME, star: star(1, { in: [15, 20481, -9000, 77, 31] }) })!, t = n.replace(/ /g, '').slice(3).split('-'), text = 'S' + t.slice(0, -1).join('-');
    for (let i = 1; i < text.length; i++) { if (text[i] === '-') continue; for (const c of SIGNS) if (c !== text[i]) expect(check(text.slice(0, i) + c + text.slice(i + 1))).not.toBe(check(text)); if (text[i + 1] && text[i + 1] !== '-' && text[i] !== text[i + 1]) expect(check(text.slice(0, i) + text[i + 1] + text[i] + text.slice(i + 2))).not.toBe(check(text)); }
  });
  it('refuses nonsense and never throws', () => {
    for (const t of ['', 'UnG', 'UnG -', 'UnG 1-1-1-1', 'UnS 11-22', 'UnX 11-2', `UnG ${'Z'.repeat(190)}-1`, 'UnS 1-ZZZZZZZZZZZ-1', 'UnG ☃-1']) expect(readNumber(t)).toHaveProperty('wrong');
    for (let i = 0; i < 3000; i++) { const r = readNumber('Un' + 'GS'[i & 1] + ' ' + Array.from({ length: 1 + rnd() * 24 }, () => (SIGNS + '--')[Math.floor(rnd() * 34)]).join('')); if ('galaxy' in r) expect(r.galaxy.level).toBeGreaterThan(5); }
  });
  it('gives none to a built-in scene', () => { expect(numberOf({ galaxy: scene, star: star(5, { in: [3, 1, 2, 0, 4] }) })).toBeNull(); expect(numberOf({ galaxy: HOME, star: star(5) })).toBeNull(); });
});

describe('names', () => {
  const a = new Namer(sky), b = new Namer(openCatalogue({ seed: 1 }));
  it('are the same for all who look, and other in another universe', () => {
    for (const g of galaxies.slice(0, 25)) expect(a.name({ galaxy: g })).toEqual(b.name({ galaxy: g }));
    const regions = Array.from({ length: 40 }, (_, i) => cellOf(BigInt(i))), other = new Namer(null, 2); expect(regions.filter(r => other.regionWord(r) === a.regionWord(r)).length).toBeLessThan(3);
  });
  it('regions: no two share a word, and each word finds its region', () => {
    const words = new Map<string, bigint>(); let none = 0;
    for (let n = 0n; n < 4000n; n++) { const w = a.regionWord(cellOf(n)); if (!w) { none++; continue; } expect(words.has(w)).toBe(false); words.set(w, n); if (n % 7n === 0n) expect(shellOf(a.regionOf(w)!)).toBe(n); }
    expect(none).toBeLessThan(20);
  });
  it('a galaxy\'s full name leads back to it, companions too', () => {
    let hosts = 0, sats = 0, bare = 0;
    for (const g of galaxies) {
      const n = a.name({ galaxy: g }); if (!n || n.full.includes('?')) { bare++; continue; }
      const parts = n.full.split(', ').reverse(), region = a.regionOf(parts[0]!)!; let at: Address | null = a.galaxyOf(parts[1]!, region); for (const p of parts.slice(2)) at = at && a.satelliteOf(p, at);
      expect(at).toEqual(g); g.path.length > 1 ? sats++ : hosts++;
    }
    expect(hosts).toBeGreaterThan(5); expect(sats).toBeGreaterThan(0); expect(bare).toBeLessThan(.6 * galaxies.length);
  });
  it('stars and worlds: every body of a system has a name of its own, none refused', () => {
    for (let i = 0; i < 150; i++) {
      const s = star(Math.floor(rnd() * 2 ** 53), { light: .01 + 3 * rnd() }), sys = makeSystem(specOf(s)), names = a.bodyNames(scene, s, sys);
      expect(names.size).toBe(sys.bodies.length); expect(new Set(names.values()).size).toBe(names.size); expect(why(a.starWord(scene, s))).toBeNull();
      expect(a.bodyNames(scene, s, sys)).toEqual(names);
      for (const x of sys.bodies) { const n = a.name({ galaxy: scene, star: s, body: x.id }, sys)!; expect(n.name).toBe(names.get(x.id)); expect(n.full.startsWith(n.name)).toBe(true); if (x.kind === 'moon') expect(n.full).toContain(names.get(x.about!)!); }
    }
  });
  it('real things keep their names, and their scenes exist', () => {
    for (const r of REAL) { expect(SCENARIO_BY_ID.has(r.scene), r.scene).toBe(true); expect(a.name({ galaxy: { scene: r.scene, seed: 1 } })!.name).toBe(r.names[0]); }
  });
  it('says what is not there', () => { expect(a.name({ galaxy: { ...HOME, path: [63] } })).toBeNull(); expect(new Namer(null).name({ galaxy: HOME })).toBeNull(); expect(a.name({ galaxy: scene, star: star(3), body: 'Z9' }, makeSystem(specOf(star(3))))).toBeNull(); });
  it('kinds of worlds follow the record', () => { expect(worldKind({ kind: 'planet', make: 'giant', warmth: 1400 })).toBe('hot giant'); expect([60, 500, 1838].map(warmth => worldKind({ kind: 'planet', make: 'neptune', warmth }))).toEqual(['ice giant', 'gas giant', 'hot giant']); expect(worldKind({ kind: 'planet', make: 'rock', warmth: 280 })).toBe('rock world'); expect(worldKind({ kind: 'dwarf', make: 'ice', warmth: 40 })).toBe('small world'); });
});
