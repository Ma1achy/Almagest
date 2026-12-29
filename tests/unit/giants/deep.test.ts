/** Inside a giant: what the old maker (cloud/giant-descent) reads and lays, as the engine asks for it. Its picture is held against the old one by tools/planetary/deep-proof.ts. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { blocks, fine, level, LEVELS, lightLayers, planet } from '../../../src/deep/core';
import { pageAt, readSite } from '../../../src/deep/site';
import { lawOf, lightMade } from '../../../src/deep/work';
import { DeepRows, fromPlace, placeAxes } from '../../../src/photometric/body/deep/pass';
import { gasRows, middle, PLACES, ROOM } from '../../../src/photometric/body/deep/store';
import marchWgsl from '../../../src/shaders/photometric/body/deep/march.wgsl?raw';

const file = readFileSync(new URL('../../../src/deep/sites/wake.site', import.meta.url)), site = await readSite(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
describe('the inside of a giant', () => {
  it('has the gas and the decks of its place', () => {
    const h = site.head; expect(h.u).toBeCloseTo(.8168, 3); expect([h.decks, h.pages.map(p => p.cells)]).toEqual([3, LEVELS.map(L => L.n)]); expect(site.numbers.length).toBe(h.numbers); expect(h.zt).toBeGreaterThan(0); expect(h.zb).toBeLessThan(-60);
    const z = lightLayers(h, LEVELS[0]!.lz); for (let i = 1; i < z.length; i++) expect(z[i]).toBeGreaterThan(z[i - 1]!); expect(z[0]).toBeCloseTo(h.deep, 1); expect(z[z.length - 1]).toBeCloseTo(h.top, 1);
    const { data, tables, suns } = gasRows(site, LEVELS.map(L => lightLayers(h, L.lz)), LEVELS.map(L => lightLayers(h, L.sz))); expect(suns[0]).toBe(tables[3]! + 1025); expect(data[52 * 10 + 48]).toBeCloseTo(site.numbers[16 + 500 + 48]!, 9); expect(tables[0]).toBe(13 * h.rows);
  });
  it('makes a page finer without moving it, and wider by its mean', () => {
    const p = Float32Array.from({ length: 8 * 64 }, (_, i) => (i >> 3) % 8 + i % 8), f = pageAt(p, 8, 32), w = pageAt(p, 8, 4), mean = (a: Float32Array) => a.reduce((q, x) => q + x, 0) / a.length; expect(mean(f)).toBeCloseTo(mean(p), 2); expect(mean(w)).toBeCloseTo(mean(p), 5); expect(f[8 * (16 * 32 + 17)]).toBeCloseTo((17.5) / 4 - .5, 2);
  });
  it('lays single blocks as it lays a whole level', () => {
    planet(site, [.12, .96, .26]); const all = level(site, 3); fine(site, 3); const ids: number[] = [], at: number[] = []; for (let i = 0; i < all.length / 513; i += 97) { ids.push(all[513 * i]!); at.push(i); }
    expect(ids.length).toBeGreaterThan(50); const b = blocks(0, ids); let off = 0; at.forEach((i, q) => { for (let k = 0; k < 512; k++) if (b[512 * q + k] !== all[513 * i + 1 + k]) off++; }); expect(off).toBe(0);
  }, 90000);
  it('holds four colours of light and tells the others', () => {
    const n = 4000, light = new Float32Array(19 * n); for (let i = 0; i < n; i++) for (let b = 0; b < 8; b++) { light[19 * i + b] = Math.exp(-(i / 900) * (1 + .1 * b)); light[19 * i + 8 + b] = 30 * Math.exp(-(i / 1500) * (1.4 - .1 * b)); }
    const k = lawOf(light, 0, [0, 2, 4, 7]), v = [0, 2, 4, 7].map(c => Math.log(light[19 * 700 + c]!)); for (let b = 0; b < 8; b++) expect(Math.exp(v.reduce((s, x, i) => s + x * k.law[5 * b + i]!, k.law[5 * b + 4]!)) / light[19 * 700 + b]!).toBeCloseTo(1, 3);
    const m = lightMade(new Float32Array(19 * 2 * 2 * 3).fill(.25), 2, 0, { beam: k, soft: k }); expect(m.layers).toBe(3); expect(m.beam[0]).toBe(0x3400); expect(m.flow[0]).toBe(95);
  });
  it('fits the card and the shader', () => {
    expect(ROOM * 2048 / 1e6).toBeLessThan(215); expect(marchWgsl).toContain('struct Deep'); expect(16 * DeepRows.rows).toBeLessThan(65536);
    PLACES.of.forEach((p, l) => { const [x, y, h] = middle(LEVELS[l]!, 0); expect(x).toBeCloseTo((-LEVELS[l]!.n / 2 + 4) * LEVELS[l]!.cell, 6); expect(y).toBe(x); expect(h).toBeGreaterThan(0); expect(p.wide).toBeGreaterThanOrEqual(p.fine); });
    const [e, n, u] = placeAxes(-92.55, -17.2), dot = (a: readonly number[], b: readonly number[]) => a.reduce((s, x, i) => s + x * b[i]!, 0); expect([dot(e, n), dot(n, u), dot(u, e)].every(x => Math.abs(x) < 1e-12)).toBe(true); expect(n[2]).toBeGreaterThan(.9);
    const p = fromPlace([.001, 0, .9999995], 45, 71492); expect(p[0]).toBeCloseTo(71.537, 2); expect(p[2]).toBeCloseTo(45 - 71.537 * .0005, 3);
  });
});
