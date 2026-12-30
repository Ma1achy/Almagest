import { describe, expect, it } from 'vitest';
import type { Bands } from '../../../../../src/core/physics/light/emission/bands';
import { samples } from '../../render/matter/twin';
import { between, material as askedMaterial } from '../../../../../src/engine/simulate/matter/endless';
import { FAMILIES } from '../../../../../src/engine/simulate/matter/families/index';
import { KINDS } from '../../../../../src/engine/simulate/matter/kinds';
import { matterSkins } from '../../render/matter/skin';
import { readMaterial } from '../../render/matter/read';
import { packMaterial } from '../../../../../src/engine/render/matter/row';
import { SUBSTANCES, substance } from '../../../../../src/core/physics/matter/substances/index';
import { TileStore, bakeCode, levelOf, mayTile, packTexel, texelM, tilesWgsl, unpackTexel, type TileAddress } from '../../../../../src/engine/render/matter/surface/tiles';
import { NO_CAUSE, NONE, type MaterialRow, type PlaceFacts } from '../../../../../src/core/physics/matter/types';
import { sure } from '../../sound/ask';

const EYE: Bands = { channels: [[[.61, 1]], [[.55, 1]], [[.465, 1]]], z: 0 };
const place = (more: Partial<PlaceFacts> = {}): PlaceFacts => ({ kelvin: 285, rainMm: 2, gravity: 9.8, ground: ['quartz', 'orthoclase', 'biotite', 'illite'].map(substance), imagined: false, ...more });
const material = (seed: number, facts: PlaceFacts) => sure(askedMaterial(seed, facts));
const mean = (r: MaterialRow) => { const s = [0, 0, 0], matters = samples(Array.from({ length: 144 }, (_, i) => [r, [i % 12 * .31, Math.floor(i / 12) * .31, 0], [0, 0, 1], .3, { ...NO_CAUSE, age: .5 }])); matterSkins(matters, EYE).forEach(k => k.sent.forEach((x, c) => { s[c]! += x / 144; })); return s; };

describe('endless materials', () => {
  it('are the same for the same address, in any order, and others for another', () => {
    const all = Array.from({ length: 300 }, (_, s) => packMaterial(material(s, place())).join()), back = Array.from({ length: 300 }, (_, s) => packMaterial(material(299 - s, place())).join()).reverse();
    expect(back).toEqual(all); expect(new Set(all).size).toBe(300);
  });
  it('are made of what is there', () => {
    for (let s = 0; s < 300; s++) for (const p of [place(), place({ kelvin: 200, rainMm: 0 }), place({ kelvin: 250 })]) {
      const r = material(s, p); r.sub.forEach(x => expect(x === NONE || p.ground.includes(x) || p.kelvin < 271 && p.rainMm > 0 && /snow|ice/.test(SUBSTANCES[x]!.id)).toBe(true));
    }
    expect(() => askedMaterial(1, place({ ground: [] }))).not.toThrow();
  });
  it('reports ground it cannot make a rock recipe from', () => {
    expect(askedMaterial(1, place({ ground: [] }))).toEqual({ ok: false, error: { kind: 'no-rock-substances', rows: [] } });
    const metal = substance('aluminium');
    expect(askedMaterial(1, place({ ground: [metal] }))).toEqual({ ok: false, error: { kind: 'no-rock-substances', rows: [metal] } });
    expect(askedMaterial(1, place({ ground: [substance('quartz'), NONE] }))).toEqual({ ok: false, error: { kind: 'unknown-ground-substance', row: NONE } });
  });
  it('are surfaces that can be drawn', () => {
    for (const m of samples(Array.from({ length: 400 }, (_, s) => {
      const r = readMaterial(packMaterial(material(s, place({ kelvin: 150 + s % 5 * 45, rainMm: s % 4, gravity: 1 + s % 20 }))));
      return [r, [s * .13, s * .07, .3], [0, .6, .8], 10 ** (-4 + s % 5), { edge: .3, own: .4, up: .8, age: .6 }];
    }))) {
      expect(m.share.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 5); expect(Math.hypot(...m.n)).toBeCloseTo(1, 5); for (const x of [m.rough, m.open, m.shade]) expect(x > 0 && x < 1.8).toBe(true);
    }
  });
  it('follow causes: water makes beds and round stones, an ice layer covers rock, drought grows nothing', () => {
    const share = (p: PlaceFacts, f: (r: MaterialRow) => boolean) => { let n = 0; for (let s = 0; s < 600; s++) n += +f(material(s, p)) / 600; return n; }, is = (id: string) => (r: MaterialRow) => FAMILIES[r.family]!.id === id;
    expect(share(place({ rainMm: 3 }), is('layered'))).toBeGreaterThan(2 * share(place({ rainMm: .05 }), is('layered')));
    expect(share(place(), is('ice'))).toBe(0); expect(share(place({ kelvin: 250 }), is('ice'))).toBe(0);
    expect(share(place({ kelvin: 250, iceThicknessM: 1 }), is('ice'))).toBeCloseTo(1); expect(share(place({ rainMm: 0 }), r => r.answers.life > 0)).toBe(0);
  });
  it('have a way from one to another without a jump in its numbers', () => {
    const a = KINDS.shingle(1), b = KINDS.scree(1), c = KINDS.soil(1);
    for (const [x, y] of [[a, b], [b, c]] as const) {
      expect(between(x, y, 0)).toBe(x); expect(between(x, y, 1)).toBe(y);
      let was = between(x, y, .001);
      for (let t = .05; t < 1; t += .05) { const now = between(x, y, t); expect(now.piece.length / was.piece.length).toBeGreaterThan(.8); expect(now.piece.length / was.piece.length).toBeLessThan(1.25); for (const s of mean(now)) expect(Number.isFinite(s)).toBe(true); was = now; }
    }
    expect(() => between(a, KINDS.leaf(1), .5)).toThrow('No way');
  });
});

describe('kept tiles', () => {
  const tile = (x: number, level = 1): TileAddress => ({ row: 0, side: 0, level, x, y: 0 });
  it('keep a surface in 8 bytes', () => {
    for (const k of ['shingle', 'brick', 'laid stone', 'soil'] as const) for (const m of samples(Array.from({ length: 200 }, (_, i) =>
      [KINDS[k](1), [i * .0137, i * .0071, 0], [0, 0, 1], .001, NO_CAUSE]))) {
      const t = unpackTexel(packTexel(m, m.n[0], m.n[1]));
      m.share.forEach((x, j) => expect(Math.abs(x - t.share[j]!)).toBeLessThan(.0061)); expect(Math.abs(t.nu - m.n[0])).toBeLessThan(.0041); expect(Math.abs(t.rough - m.rough)).toBeLessThan(.0021); expect(Math.abs(t.shade - m.shade)).toBeLessThan(.0041); expect(Math.abs(t.open - m.open)).toBeLessThan(.0021);
    }
    expect(mayTile(KINDS.brick(1))).toBe(true); expect(mayTile(KINDS.granite(1))).toBe(false); expect(bakeCode()).toContain(tilesWgsl);
  });
  it('are never coarser than a pixel', () => { for (const fp of [1e-4, 1e-3, .0017, .02, 3]) { expect(texelM(levelOf(fp))).toBeLessThanOrEqual(fp * 1.000001); expect(texelM(levelOf(fp))).toBeGreaterThan(fp / 2.01); } });
  it('are made a few a frame, the largest first, and the oldest go', () => {
    const s = new TileStore(4, 2), ask = (...x: number[]) => x.map(i => ({ tile: tile(i), pixels: 100 - i }));
    expect(s.frame(ask(3, 1, 2)).map(t => t.tile.x)).toEqual([1, 2]); expect(s.frame(ask(1, 2, 3)).map(t => t.tile.x)).toEqual([3]); expect(s.frame(ask(3, 4)).map(t => t.tile.x)).toEqual([4]);
    expect(s.frame(ask(3, 4, 5)).map(t => t.tile.x)).toEqual([5]); expect(s.slot(tile(3))).toBeDefined(); expect(s.slot(tile(1)) === undefined || s.slot(tile(2)) === undefined).toBe(true);
    const t = new TileStore(2, 8); expect(t.frame(ask(1, 2, 3)).length).toBe(2); expect(t.frame(ask(1, 2, 3)).length).toBe(0);
    expect(new Set([1, 2].map(x => t.slot(tile(x)))).size).toBe(2); t.clear(); expect(t.slot(tile(1))).toBeUndefined(); expect(new TileStore().bytes).toBe(32 * 2 ** 20);
  });
});
