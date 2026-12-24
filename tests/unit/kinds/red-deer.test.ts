import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { randF32 } from '../../../src/core/rng';
import { newFields } from '../../../src/engine/fields/stubs';
import type { Cell, Made } from '../../../src/engine/kind';
import { cellLevel } from '../../../src/engine/place';
import { onSite } from '../../../src/engine/scene';
import { BUILDER, clip, form } from '../../../src/fauna/core';
import { coatWord, sentByHair } from '../../../src/fauna/fur';
import { redDeer, someDeer } from '../../../src/kinds/red-deer/index';
import { posed } from '../engine/pose';

const place = onSite(0, [0, 0, 0], 0).place, wasm = readFileSync(new URL('../../../src/fauna/fauna.wasm', import.meta.url));
describe('a red deer', () => {
  it('is grown by the builder that its kept forms are named after, which tells nobody\'s home', () => {
    expect(BUILDER.split('-')[0], 'fauna.wasm was built anew: write its first eight figures into BUILDER (src/fauna/core.ts)').toBe(createHash('sha256').update(wasm).digest('hex').slice(0, 8));
    expect(wasm.toString('latin1')).not.toMatch(/\/(Users|home)\/|[A-Z]:\\Users/);
  });
  it('stands on the ground and inside its reach all through its round', () => {
    for (const id of ['hind', 'stag', 'calf'] as const) for (let k = 0; k < 13; k++) {
      const item = someDeer(1, place, id, k / 13), c = posed(redDeer, { ...item, pieces: [{ number: 0 }], groups: undefined }, 2, 1, 1200)[0]!;
      const z = c.map(x => x.p[2]), g = item.groups![0]!, far = Math.max(...c.map(x => Math.hypot(...x.p.map((v, i) => v - g.at[i]!)))); expect(Math.min(...z), `${id} ${k}`).toBeGreaterThan(-0.03); expect(Math.min(...z), `${id} ${k}`).toBeLessThan(0.03); expect(far).toBeLessThan(g.reachM);
    }
  }, 300_000);
  it('is somewhere else a moment later, and back where it was after a round', () => {
    const c = clip(someDeer(1, place, 'hind', 0).data.form.who, 9.81, 7, 12), f = new Float32Array(c.words.buffer), root = (i: number) => [0, 1, 2].map(k => f[(i % c.frames) * c.bones * 5 + 2 + k]!), gone = (a: number, b: number) => Math.hypot(...root(a).map((x, i) => x - root(b)[i]!));
    expect(c.frames).toBe(624); expect(gone(0, c.frames - 1)).toBeLessThan(0.02); expect(Math.max(...Array.from({ length: c.frames }, (_, i) => gone(0, i)))).toBeGreaterThan(1.5);
    // Nowhere faster than a brisk walk: 1.5 m/s.
    for (let i = 1; i < c.frames; i++) expect(gone(i, i - 1) * 12).toBeLessThan(2.2);
  });
  it('has the colours of its pigments', () => {
    const own = [[0.04, 0.3], [0.3, 4.5], [6, 1.5]] as const, byte = (x: number) => Math.round(Math.sqrt(x / 8) * 255);
    for (const [dark, red] of [[0.6, 2.4], [0.1, 1.2], [2.3, 1.8], [0.05, 0.6]] as const) { const w = coatWord(byte(dark) | byte(red) << 8 | 40 << 16), s = [0, 8, 16].map(b => (w >>> b & 255) / 255); expect(w >>> 24).toBe(40); expect(s[0]! + s[1]! + s[2]!).toBeCloseTo(1, 1);
      for (const um of [0.62, 0.55, 0.46]) expect(Math.abs(own.reduce((a, [d, r], i) => a + s[i]! * sentByHair(d, r, um), 0) - sentByHair(dark, red, um)), `${dark} ${red} ${um}`).toBeLessThan(0.035); }
  });
  it('gets finer without moving its outline, and says how much it holds', () => {
    const item = someDeer(1, place, 'hind').data, at = redDeer.levels.map((l, i) => i ? Object.entries(redDeer.jobs!).filter(([n]) => n === l.needs!.job || n === l.more![0]!.needs?.job).map(([, j]) => j.run(item.form) as Made) : []);
    at.forEach((m, i) => { const bytes = m.reduce((a, x) => a + x.index.byteLength + x.words.byteLength, 0); if (i) expect(bytes, `level ${i}`).toBeLessThan(redDeer.levels[i]!.bytes(item)); });
    const { who } = item.form, a = form(who, { fine: 3, splits: 0, tufts: 0 }), b = form(who, { fine: 3, splits: 1, tufts: 0 }), skin = (x: typeof a) => { const n: number[] = []; for (let i = 0; i < x.words.length; i += 8) if (x.words[i + 5]! >>> 24 === 0) n.push(i); return n; }, fa = new Float32Array(a.words.buffer), fb = new Float32Array(b.words.buffer);
    const off = skin(a).map(i => Math.hypot(...[0, 1, 2].map(k => fa[i + k]! - fb[i + k]!))).sort((x, y) => x - y); expect(off[Math.floor(off.length * 0.99)]).toBeLessThan(0.004);
  }, 300_000);
  it('lives where grass grows and it is cool', () => {
    const herd = (kelvin: number, rainMm: number) => { const fields = newFields(); fields.own({ id: 't', field: 'climate', value: () => Array.from({ length: 12 }, () => ({ kelvin, rainMm, wind: [0, 0, 0] as const })) }); const sealed = fields.seal(), level = cellLevel(6.4e6, 600); let n = 0;
      for (let i = 0; i < 60; i++) { const cell: Cell = { frame: 'a', level, at: [1, 5000 + i, 7000 - 3 * i], layer: 0 }; n += [...redDeer.place!.items({ seed: 1, settings: { amount: 1 }, body: { id: 'a', radiusM: 6.4e6, gravity: 9.81 }, fields: sealed, chance: (k, q) => randF32(cell.at[1], cell.at[2], k, q) }, cell)].length; } return n; };
    expect(herd(281, 2.5)).toBeGreaterThan(20); expect(herd(300, 0.05)).toBe(0); expect(herd(250, 1)).toBe(0);
  });
});
