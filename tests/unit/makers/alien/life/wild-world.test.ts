/** Alien plants on one generated world, by its own maps: on dry ground, the same twice, each in the one cell that asks. With `WILD_FIND` it looks for landing places instead: "seed mass world" with commas between. */
import { describe, expect, it } from 'vitest';
import { fieldsWith, groundOfCell } from '../../../../../src/engine/fields/near';
import { cellLevel, placeContext, type NearGround } from '../../../../../src/engine/place';
import type { Cell } from '../../../../../src/engine/kind';
import { withLife } from '../../../../../src/universe/common';
import { makeSystem } from '../../../../../src/universe/systems/make';
import { livingPlanet } from '../../../../../src/kinds/planet/living/of-body';
import { globeOf } from '../../../../../src/kinds/planet/living/ground/relief';
import { landOf as groundLand } from '../../../../../src/kinds/planet/living/record';
import { faceOf } from '../../../../../src/core/math/cube';
import { growthOf } from '../../../../../src/makers/flora/sites/grown';
import { holdsAt, landOf, taken } from '../../../../../src/makers/alien/wild/claim';
import { alienWild, BANDS } from '../../../../../src/kinds/alien-wild/index';

type V3 = [number, number, number];
function worldOf(seed: number, mass: number, id: string) {
  const s = withLife(makeSystem({ seed, mass, age: 4.6, metals: 0 }), { imagined: 1, peoples: 0 }), body = s.bodies.find(b => b.id === id)!, planet = livingPlanet(s, body), land = landOf(planet.imagined, planet, planet.past!.star)!, R = body.radius;
  const g = growthOf({ planet, radiusM: R, globe: globeOf(planet, R), grown: true }), at = (d: V3) => { const f = faceOf([...d]), [x, y] = g.causes.onFace(f.face, f.u, f.v), h = g.causes.at(f.face, x, y); return { h, k: taken(land, h, d) }; };
  return { planet, land, R, g, at };
}
/** The best of `n` places spread evenly over a world. */
function best({ at, land }: ReturnType<typeof worldOf>, n: number) {
  const all: { k: number; d: V3; h: ReturnType<typeof at>['h'] }[] = []; let ground = 0, held = 0;
  for (let i = 0; i < n; i++) { const z = 1 - (2 * i + 1) / n, r = Math.sqrt(1 - z * z), a = i * 2.399963, d: V3 = [r * Math.cos(a), r * Math.sin(a), z], { h, k } = at(d); if (h.bank >= 0) ground++; held += k; if (k > 0) all.push({ k: k * land.sorts.reduce((s, x, q) => s + holdsAt(land, q, h, d) * Math.min(x.g.size, 5), 0), d, h }); }
  return { all: all.sort((a, b) => b.k - a.k), ground: ground / n, held: held / Math.max(ground, 1) };
}
describe.runIf(process.env.WILD_FIND)('looks', () => {
  it.each((process.env.WILD_FIND ?? '').split(',').map(w => w.split('_')))('%s %s %s', (seed, mass, id) => {
    const w = worldOf(Number(seed), Number(mass), id!), { all, ground, held } = best(w, 3000), deg = 180 / Math.PI, p = w.planet;
    console.log(`WILD ${seed} ${mass} ${id}: ${w.land.name}, star ${p.past!.star.toFixed(0)} K, ${(p.warmth - 273.15).toFixed(0)} C, ${(p.gravity / 9.81).toFixed(2)} g, ${(p.pressure / 1e5).toFixed(1)} bar, still ${!!p.still}, day ${p.day.toFixed(0)} s | land ${(100 * ground).toFixed(0)} %, held of it ${(100 * held).toFixed(0)} %`);
    for (const { k, d, h } of all.slice(0, 6)) console.log(`WILD   ${k.toFixed(2)} at ${(Math.asin(d[2]) * deg).toFixed(4)}, ${(Math.atan2(d[1], d[0]) * deg).toFixed(4)}: ${h.T.toFixed(0)} C, wet ${h.wet.toFixed(2)}, ${h.h.toFixed(0)} m, slope ${Math.hypot(h.gx, h.gy).toFixed(2)}, water ${h.bank.toFixed(0)} m off`);
  }, 600_000);
});
describe.runIf(!process.env.WILD_FIND)('on a generated world', () => {
  it('stand on dry ground of the cell that asks, the same twice, and light the ground where they glow', () => {
    const w = worldOf(302, 1.17, 'A4'), { all } = best(w, 500); expect(all.length).toBeGreaterThan(0); const { d } = all[0]!, land = { ...groundLand(w.planet)!, grown: true }, g: NearGround = { body: 'w', frame: 'w', radiusM: w.R, gravity: w.planet.gravity, seed: w.planet.seed, eyeM: [0, 0, 0], land } as never;
    expect(alienWild.wanted!({ spheres: [{ land }] } as never)).toEqual({}); let count = 0;
    BANDS.forEach((b, layer) => {
      const level = cellLevel(w.R, b.cellM), n = 2 ** level, a = faceOf([...d]), cell: Cell = { frame: 'w', level, layer, at: [a.face, Math.floor((a.u + 1) / 2 * n), Math.floor((a.v + 1) / 2 * n)] } as never;
      const ask = () => [...alienWild.place!.items(placeContext(alienWild, cell, g, fieldsWith([alienWild], groundOfCell(g.land, w.R, cell)), {}), cell)], items = ask(); expect(JSON.stringify(ask())).toBe(JSON.stringify(items));
      const t0 = performance.now(); ask(); console.log(`layer ${layer}: ${items.length} forms, ${items.reduce((s, i) => s + i.pieces!.length, 0)} plants, ${(performance.now() - t0).toFixed(0)} ms`);
      expect(new Set(items.map(i => i.n)).size).toBe(items.length);
      for (const i of items) for (const { m } of i.pieces! as readonly { m: readonly number[] }[]) { count++; expect(m.every(Number.isFinite)).toBe(true); expect(Math.hypot(m[3]!, m[7]!)).toBeLessThan(b.cellM * 2.5); expect(m[10]!).toBeGreaterThan(0); }
    });
    expect(count).toBeGreaterThan(5);
  }, 600_000);
});
