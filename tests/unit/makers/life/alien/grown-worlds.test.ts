import { PLANT, type PlantId } from '../../../../../src/makers/life/flora/herbs/records';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { fieldsWith, groundOfCell } from '../../../../../src/engine/run/fields/near';
import { cellLevel, placeContext, type NearGround } from '../../../../../src/engine/run/things/place';
import type { Cell } from '../../../../../src/engine/run/things/kind';
import { WANTS as DRAWN } from '../../../../../src/makers/life/flora/places/place';
import { TROPICS } from '../../../../../src/makers/life/flora/herbs/tropics';
import { AGES_OF_WOOD, Ground, Growth, HERBS, WANTS, companyOf, growthOf, shedOf } from '../../../../../src/makers/life/flora/sites/grown';
import { SPECIES } from '../../../../../src/makers/life/flora/growth/species';
import { faceOf, texelM } from '../../../../../src/core/math/geometry/cube';
import { makePage } from '../../../../../src/kinds/land/planet/land/page/index';
import { PAINTED } from '../../../../../src/makers/land/planet-sites/made/placed';
import { world } from '../../../../../src/makers/land/planet-sites/land/ground/relief';
import type { Here } from '../../../../../src/makers/land/planet-sites/living/ground/causes';
import { WORLDS, landOf, type Planet } from '../../../../../src/makers/land/planet-sites/living/record';
import { globeOf } from '../../../../../src/makers/land/planet-sites/living/ground/relief';
import { tree } from '../../../../../src/kinds/life/tree/index';
import { herb } from '../../../../../src/kinds/life/herb/index';
import { CELL, treesIn } from '../../../../../src/engine/simulate/life/tree/sown';

afterEach(() => new Promise<void>(r => { setTimeout(r); }));
const R = 6.2e6, planet: Planet = { ...WORLDS.wet, seed: 20261 };
let living: { planet: Planet; radiusM: number; globe: ReturnType<typeof globeOf> }, one: Growth;
interface Place { face: number; h: Here }
const spots = new Map<string, Place>(), like = new Map<string, Place[]>(), LIKE = 4;
beforeAll(() => {
  living = { planet, radiusM: R, globe: globeOf(planet, R) }; one = new Growth(living);
  const want: Record<string, (h: Here) => boolean> = { mild: h => h.T > 7 && h.T < 14 && h.wet > 0.42 && h.wet < 0.65 && h.whole > 0.8 && Math.hypot(h.gx, h.gy) < 0.2, dry: h => h.T > 14 && h.wet > 0.1 && h.wet < 0.16, cold: h => h.T < -2 && h.T > -12 && h.snow < 0.6, hot: h => h.T > 22 && h.wet > 0.6 };
  for (let k = 0; k < 2000 && !(like.size === 4 && [...like.values()].every(all => all.length === LIKE)); k++) { const face = k % 6, h = one.causes.at(face, ((k * 0.61803) % 1 - 0.5) * 1.5 * R, ((k * 0.41421) % 1 - 0.5) * 1.5 * R); if (h.h < 10 || h.bank < 30) continue; for (const [n, is] of Object.entries(want)) { const all = like.get(n) ?? []; if (all.length === LIKE || !is(h)) continue; like.set(n, all); all.push({ face, h }); if (!spots.has(n)) spots.set(n, { face, h }); } }
});
const level = { high: () => 0, deep: () => 0 }, key = (t: { x: number; y: number; stem: { id: number; S: { name: string } } }) => `${t.x.toFixed(3)},${t.y.toFixed(3)},${t.stem.id},${t.stem.S.name}`;

describe('a world by its causes', () => {
  it('has mild, dry, cold and hot land', () => { expect([...spots.keys()].sort()).toEqual(['cold', 'dry', 'hot', 'mild']); });
  it('grows the same trees for whoever asks, in any order, and two neighbours agree on their border', () => {
    const { face, h: { x, y } } = spots.get('mild')!, a = new Ground(one, face, level), b = new Ground(new Growth(living), face, level);
    const left = [...a.trees(x, y, x + 60, y + 60)].map(key), right = [...a.trees(x + 60, y, x + 120, y + 60)].map(key);
    const later = [...b.trees(x + 60, y, x + 120, y + 60)].map(key), whole = [...b.trees(x, y, x + 120, y + 60)].map(key);
    expect(left.length + right.length).toBeGreaterThan(20); expect(later.sort()).toEqual([...right].sort()); expect(whole.sort()).toEqual([...left, ...right].sort());
  });
  it('its small plants are the same twice, and belong to one cell only', () => {
    const { face, h: { x, y } } = spots.get('mild')!, a = new Ground(one, face, level), of = (g: Ground, x0: number, x1: number) => HERBS.flatMap((n, q) => [...g.plants(q, 0, x0, y, x1, y + 4)].map(s => `${n} ${s.x.toFixed(3)} ${s.y.toFixed(3)}`)).sort();
    const whole = of(a, x, x + 8); expect(whole.length).toBeGreaterThan(50); expect([...of(new Ground(new Growth(living), face, level), x + 4, x + 8), ...of(a, x, x + 4)].sort()).toEqual(whole);
  });
  it('its causes run on over the edges of their tiles', () => {
    const { face, h } = spots.get('mild')!; let last: Here | null = null, most = 0;
    for (let k = 0; k < 625; k++) { const g = one.causes.at(face, h.x + 8 * k, h.y + 3 * k); if (last && last.bank > 29 && g.bank > 29) most = Math.max(most, Math.abs(g.wet - last.wet), Math.abs(g.T - last.T) / 10, Math.abs(g.soil - last.soil)); last = g; }
    expect(most).toBeLessThan(0.25);
  });
  it('the shares of the ground that its companies have are one, and change slowly over 5 km', () => {
    const { face, h } = spots.get('mild')!; let before = new Map<string, number>(), most = 0; const seen = new Set<string>();
    for (let k = 0; k < 500; k++) { const now = new Map(one.steps(face, h.x + 10 * k, h.y).map(s => [JSON.stringify(s.step), s.share])); expect([...now.values()].reduce((a, b) => a + b, 0)).toBeGreaterThan(0.97); if (k) for (const n of new Set([...now.keys(), ...before.keys()])) most = Math.max(most, Math.abs((now.get(n) ?? 0) - (before.get(n) ?? 0))); before = now; for (const n of now.keys()) seen.add(n); }
    expect(most).toBeLessThan(0.6); expect(seen.size).toBeGreaterThan(1);
  });
});
describe('who is there follows from the needs', () => {
  it('a desert has no reeds and no wet woods, a cold height no palms', () => {
    const { h } = spots.get('dry')!, cold = spots.get('cold')!.h; for (const n of ['reed', 'cattail', 'sphagnum', 'iris', 'water-lily', 'fern']) expect(one.thrive(n, h, 1), n).toBe(0); for (const n of ['heliconia', 'ginger', 'barrel', 'agave', 'philodendron']) expect(one.thrive(n, cold, 0.5), n).toBe(0);
    for (let flora = 0; flora < 8; flora++) for (let age = 0; age < AGES_OF_WOOD.length; age++) {
      for (let wet = 0; wet < 8; wet++) for (const k of companyOf({ warm: 0, wet, age, flora }).kinds) expect(SPECIES[k.name]!.niche.T, k.name).toBeLessThan(15);
      for (let warm = 3; warm < 9; warm++) for (const k of companyOf({ warm, wet: 1, age, flora }).kinds) expect(['willow', 'alder', 'swamp-cypress', 'redwood', 'kapok', 'fig'], k.name).not.toContain(k.name);
    }
  });
  it('the ground is covered, by those who bear the place best: who does not do a fifth as well holds little of it', () => {
    const at = ({ face, h }: Place) => { const g = new Ground(one, face, level), by = new Map<string, number>(); HERBS.forEach((id, q) => { let k = 0; for (const p of g.plants(q, 1, h.x, h.y, h.x + 40, h.y + 40)) k += (p.size * PLANT[id as PlantId].reach) ** 2; if (k) by.set(id, k); }); return by; };
    const suit = (id: string, h: Here) => { const W = WANTS[id]!, b = (v: number, [m, s]: readonly [number, number]) => Math.exp(-0.5 * ((v - m) / s) ** 2);   return b(h.wet, W.wet) * b(h.T + 0.1 * (h.swing - 14), W.T); };
    for (const n of ['mild', 'dry', 'cold']) {
      const shares = like.get(n)!.map(place => {
        const by = at(place), { h } = place, best = Math.max(...HERBS.map(id => suit(id, h))), all = [...by].reduce((a, [, k]) => a + k, 0);
        expect(all, n).toBeGreaterThan(30);
        return [...by].reduce((a, [id, k]) => a + (suit(id, h) > 0.2 * best ? k : 0), 0) / all;
      });
      expect(shares.length, n).toBeGreaterThan(1);
      console.log(n, 'worst square', Math.min(...shares).toFixed(2), 'of', shares.length);
      expect(shares.reduce((a, b) => a + b) / shares.length, n + ' ' + shares.map(x => x.toFixed(2)).join(' ')).toBeGreaterThan(0.85);
    }
    const mild = at(spots.get('mild')!), dry = at(spots.get('dry')!); expect(mild.size).toBeGreaterThan(4); for (const id of ['moss', 'feather-moss', 'sedge']) expect(dry.get(id) ?? 0).toBe(0);
  });
});
describe('hot wet ground', () => {
  it('under a young wood at the equator is green and has fallen leaves, thinly', () => {
    const o = -170 * Math.PI / 180, wet = { planet: WORLDS.wet as Planet, radiusM: R, globe: globeOf(WORLDS.wet as Planet, R) }, own = new Growth(wet), f = faceOf([Math.cos(o), Math.sin(o), 0]), [x, y] = own.causes.onFace(f.face, f.u, f.v), g = new Ground(own, f.face, level), S = 12, area = (2 * S) ** 2, by = new Map<string, number>();
    let held = 0; HERBS.forEach((id, q) => { let n = 0; for (const p of g.plants(q, 0, x - S, y - S, x + S, y + S)) { n++; held += Math.PI * (p.size * PLANT[id as PlantId].reach) ** 2; } if (n) by.set(id, n); });
    const leaves = [...g.litter(x - S, y - S, x + S, y + S)];
    expect(by.size).toBeGreaterThan(5); expect(held / area).toBeGreaterThan(0.6); expect(leaves.length).toBeGreaterThan(20); expect(leaves.length).toBeLessThan(0.8 * area);
  }, 240000);
  it('has kinds that no drawn place reads, and leaves that go by the nearest in shape', () => {
    for (const k of Object.keys(TROPICS)) { expect(DRAWN[k], k).toBeUndefined(); expect(HERBS).toContain(k); }
    expect(shedOf(SPECIES.oak!)).toBe('oak'); expect(shedOf(SPECIES.spruce!)).toBeNull(); expect(shedOf(SPECIES.palm!)).toBeNull(); expect(shedOf(SPECIES.cecropia!)).toBe('kapok');
  });
});
describe('the kinds ask the world and not a name', () => {
  const land = () => ({ ...landOf(planet)!, grown: true }), scene = (l: object) => ({ spheres: [{ land: l }] }) as never;
  it('trees and small plants are wanted on it, and on no planet that says nothing', () => { expect(tree.wanted!(scene(land()))).not.toBeNull(); expect(herb.wanted!(scene(land()))).not.toBeNull(); expect(tree.wanted!(scene(landOf(planet)!))).toBeNull(); expect(herb.wanted!(scene(landOf(planet)!))).toBeNull(); });
  it('its trees stand in the cell that asks, on the ground there, on every face', () => {
    const { face, h } = spots.get('mild')!, d = one.causes.dir(face, h.x, h.y), lv = cellLevel(R, CELL), n = 2 ** lv, a = faceOf(d), g: NearGround = { body: 'w', frame: 'w', radiusM: R, gravity: 9.6, seed: planet.seed, eyeM: [0, 0, 0], land: land() };
    const cell: Cell = { frame: 'w', level: lv, at: [a.face, Math.floor((a.u + 1) / 2 * n), Math.floor((a.v + 1) / 2 * n)] }, fields = fieldsWith([tree], groundOfCell(g.land, R, cell)), ctx = placeContext(tree, cell, g, fields, { amount: 1, sorts: 'oak' }), all = [...treesIn(ctx, cell)];
    expect(all.length).toBeGreaterThan(10); for (const t of all) { const q = faceOf([...t.at]), r = Math.hypot(...t.at) - R; expect(Math.floor((q.u + 1) / 2 * n)).toBe(cell.at[1]); expect(Math.floor((q.v + 1) / 2 * n)).toBe(cell.at[2]); expect(Math.abs(r + 0.05 - fields.at('land.relief', { body: 'w', dir: t.up, radiusM: R }))).toBeLessThan(0.02); }
  });
  it('its ground close by shows soil and mould between the plants, and from afar what it always showed', () => {
    const { face, h } = spots.get('mild')!, d = one.causes.dir(face, h.x, h.y), a = faceOf(d), page = (texel: number, grown: boolean) => { const lv = Math.round(Math.log2(texelM(R, 0) / texel)), n = 2 ** lv; return makePage(world(grown ? land() : landOf(planet)!, R), a.face, lv, Math.floor((a.u + 1) / 2 * n), Math.floor((a.v + 1) / 2 * n)); };
    const far = page(1500, true), plain = page(1500, false), near = page(0.4, true); expect(far.share).toEqual(plain.share); expect(far.height).toEqual(plain.height); expect(far.names).toEqual(plain.names);
    expect(near.names[0]).toBe(PAINTED); const seen = Array.from({ length: near.share.length / 4 }, (_, k) => [0, 1, 2].map(c => (near.share[4 * k + c]! / 255) ** 2)); expect(seen.every(v => v.every(x => x > 0.002 && x < 0.9))).toBe(true); const heights = (p: typeof near) => p.height.filter((_, k) => k % 2 === 0); expect(heights(near)).toEqual(heights(page(0.4, false)));
    expect(near.cover).toEqual(page(0.4, false).cover); expect(near.cover.some(v => v > 0)).toBe(true);
  });
});

it('keeps dated growth distinct on the same terrain and has no terrestrial plants before their era', () => {
  const { face, h } = spots.get('mild')!;
  const recent = growthOf(living);
  const young = growthOf({ ...living, planet: { ...planet, age: 1.5 } });
  const patch = new Ground(young, face, level);
  expect(young).not.toBe(recent);
  expect(HERBS.some(id => recent.thrive(id, h, 1) > 0)).toBe(true);
  expect(HERBS.every(id => young.thrive(id, h, 1) === 0)).toBe(true);
  expect([...patch.trees(h.x, h.y, h.x + 60, h.y + 60)]).toHaveLength(0);
  expect(patch.open(h.x, h.y)).toBe(1);
});
