import { valueOf } from '../../names/value';
import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { openCatalogue } from '../../../../src/universe/catalogue/index';
import { defaultCosmology } from '../../../../src/core/physics/cosmology';
import { packSky, unpackSky } from '../../../../src/universe/sky/opening';
import { KNOTS } from '../../../../src/universe/interface';
import { HOME } from '../../../../src/universe/address/home';
import { readEntries } from '../../../../src/universe/sky/index';
import { entries } from '../fake';

const cosmos = defaultCosmology();

const FILE = 'src/universe/sky/opening.bin';
it('gives back the same galaxies: name, address and row to the bit, light within .03 %, place within 16 pc', () => {
  const e = entries(), from = { cell: [40, 173, 50] as [number, number, number], offset: [0, 0, 0] as [number, number, number] }, looks = [{ axis: [0, 0, 1] as [number, number, number], half: Math.PI, magnitude: 13 }], back = valueOf(unpackSky(packSky({ from, looks, entries: e })));
  expect(back.looks).toEqual(looks); expect(back.from).toEqual(from); expect([...back.entries.name]).toEqual([...e.name]); expect([...back.entries.address]).toEqual([...e.address]); expect(new Uint8Array(back.entries.gpu)).toEqual(new Uint8Array(e.gpu));
  e.light.forEach((x, i) => expect(Math.abs(back.entries.light[i]! / x - 1)).toBeLessThan(3e-4)); e.offset.forEach((x, i) => expect(Math.abs(back.entries.offset[i]! - x)).toBeLessThan(1.6e-5));
  expect(readEntries(back.entries, from).map(s => s.key)).toEqual(readEntries(e, from).map(s => s.key)); expect(unpackSky(packSky({ from, looks, entries: e }).slice(0, -1))).toMatchObject({ ok: false, error: { kind: 'rows' } });
});
it('has room for the extreme galaxies: the most and the least light in each band, far cells, any magnitude', () => {
  const e = entries(), from = { cell: [0, 0, 0] as [number, number, number], offset: [0, 0, 0] as [number, number, number] }, sky = openCatalogue(), most = new Float64Array(8), least = new Float64Array(8).fill(Infinity);
  for (let k = 0; k < KNOTS.length; k++) sky.sampleAt(k).light.forEach((x, i) => { most[i % 8] = Math.max(most[i % 8]!, x); if (x > 0) least[i % 8] = Math.min(least[i % 8]!, x); });
  expect(Math.max(...most)).toBeGreaterThan(1.3e12); expect(Math.max(...most)).toBeLessThan(1e14);
  const rows = [Array.from(most), Array.from(least), new Array<number>(8).fill(1e15), new Array<number>(8).fill(0)]; rows.forEach((row, i) => e.light.set(row, 8 * i));
  e.address.set([12, 90000, -90000, 77000, 7, 2 ** 31 - 1, -1], 0); e.rank.set([-27, 30, 14, 0]);
  const back = valueOf(unpackSky(packSky({ from, looks: [], entries: e }))).entries; expect([...back.address]).toEqual([...e.address]); expect([...back.rank]).toEqual([...e.rank]);
  e.light.forEach((x, i) => { const y = back.light[i]!; if (x >= .1) expect(Math.abs(y / x - 1)).toBeLessThan(3e-4); else if (x > 0) expect(y).toBeCloseTo(.1, 6); else expect(y).toBe(0); });
}, 120000);
it.runIf(existsSync(FILE))('ships what the catalogue finds today: any change of its laws asks for a new file', () => {
  const sky = openCatalogue(), { from, looks, entries: e } = valueOf(unpackSky(new Uint8Array(readFileSync(FILE)))); expect(e.count).toBeGreaterThan(3000); expect(looks[0]!.half).toBe(Math.PI);
  expect(valueOf(sky.recordNow(HOME, cosmos.etaNowMpc)).place).toEqual(from);
  const near = [...sky.stream({ etaNow: cosmos.etaNowMpc, s: 1, origin: from, apex: from, axis: [1, .2, .1], cosHalf: Math.cos(.3), chi: [0, 9600], cut: { magnitude: 11.5 } })], have = new Map(readEntries(e, from, Infinity).map(s => [s.key, s])); let n = 0;
  for (const part of near) for (const s of readEntries(part, from, Infinity)) { const q = have.get(s.key); expect(q, s.key).toBeDefined(); expect(q!.name).toEqual(s.name); expect(q!.light[4]! / s.light[4]!).toBeCloseTo(1, 3); n++; }
  expect(n).toBeGreaterThan(0);
}, 180000);
