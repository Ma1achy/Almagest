/** Alien lands met on generated worlds (src/makers/alien/wild): drawn by needs from the one seed of a world's imagined life, moved within the old makers' plans, and nothing at all without that seed. */
import { describe, expect, it } from 'vitest';
import { withLife } from '../../../../src/universe/common';
import { makeSystem } from '../../../../src/universe/systems/make';
import { livingPlanet } from '../../../../src/kinds/planet/living/of-body';
import type { Planet } from '../../../../src/kinds/planet/living/record';
import type { Here } from '../../../../src/kinds/planet/living/ground/causes';
import { claim, fitting, groundOf, holdsAt, landFrom, landOf, meets, plansOf, suits, taken } from '../../../../src/makers/alien/wild/claim';
import { LANDS, NEEDS, within } from '../../../../src/makers/alien/wild/needs';
import { FORMS, formOf, wildMaker } from '../../../../src/makers/alien/wild/form';
import { alienWild, wildOn } from '../../../../src/kinds/alien-wild/index';
import { plants } from '../../../../src/makers/alien/wild/stand';
import { wordsOf } from '../../../../src/makers/craft/laid/kind';
import kept from '../../../../src/makers/alien/wild/lands.json';

const ALL = { imagined: 1, peoples: 0 };
const worlds = Array.from({ length: 500 }, (_, i) => withLife(makeSystem({ seed: i + 1, mass: [0.25, 0.6, 1, 1.3][i % 4]!, age: 4.6, metals: 0 }), ALL)).flatMap(s => s.bodies.filter(b => b.make === 'sea').map(b => livingPlanet(s, b)));
const landed = worlds.flatMap(p => { const l = landOf(p.imagined, p, p.past!.star); return l ? [{ p, l }] : []; });
const here = (o: Partial<Here>): Here => ({ x: 1200, y: -340, h: 40, gx: 0.05, gy: 0, T: 10, wet: 0.5, soil: 0.8, whole: 1, snow: 0, rock: 0, swing: 8, bank: 30, salt: 0, age: 100, warmth: 3, water: 3, years: 1, floraA: 0, floraB: 0, floraC: 0, grass: 0.6, ...o });
const ways = Array.from({ length: 4000 }, (_, i) => { const z = 1 - (2 * i + 1) / 4000, r = Math.sqrt(1 - z * z), a = i * 2.399963; return [r * Math.cos(a), r * Math.sin(a), z]; });

describe('which land', () => {
  it('is none without a seed, and none where no need is met', () => {
    for (const { p } of landed.slice(0, 20)) { expect(landOf(undefined, p, p.past!.star)).toBeNull(); const { imagined, ...plain } = p; void imagined; expect(wildOn({ seed: 1, gravity: 9, oldestGyr: 3, planet: plain as Planet, grown: true })).toBeNull(); expect(wildOn({ seed: 1, gravity: 9, oldestGyr: 3, planet: p, grown: true })).not.toBeNull(); expect(wildOn({ seed: 1, gravity: 9, oldestGyr: 3, planet: p })).toBeNull(); }
    const { p } = landed[0]!; expect(landOf(7, { ...p, warmth: 700 }, 5772)).toBeNull(); expect(landOf(7, { ...p, pressure: 5e7 }, 5772)).toBeNull(); expect(landOf(7, { ...p, gravity: 60 }, 5772)).toBeNull();
    expect(alienWild.wanted!({ spheres: [{ land: { seed: 1, gravity: 9, oldestGyr: 3, planet: { ...p, imagined: undefined }, grown: true } }] } as never)).toBeNull();
  });
  it('is one whose needs the world meets, and many worlds have different ones', () => {
    const names = new Set(landed.map(x => x.l.name)); expect(names.size).toBeGreaterThan(5); expect(landed.length / worlds.length).toBeGreaterThan(0.2); expect(landed.length / worlds.length).toBeLessThan(0.9);
    for (const { p, l } of landed) { const n = NEEDS[l.name]; expect(meets(n, p, p.past!.star)).toBeGreaterThan(0); expect(within(n.star, p.past!.star)).toBeGreaterThan(0); expect(within(n.pull, p.gravity / 9.81)).toBeGreaterThan(0); expect(within(n.air, p.pressure / 1e5)).toBeGreaterThan(0); if ('still' in n) expect(!!p.still).toBe(n.still); }
  });
  it('is the same for the same world, and another for another seed where several fit', () => {
    const { p } = landed.find(({ p }) => fitting(5, p, p.past!.star).length > 2)!, star = p.past!.star, fit = fitting(5, p, star).map(f => f.name);
    expect(landOf(5, p, star)).toEqual(landOf(5, p, star)); const got = new Set(Array.from({ length: 80 }, (_, i) => landOf(i * 7919 + 1, p, star)!.name)); expect(got.size).toBeGreaterThan(1); for (const n of got) expect(fit).toContain(n);
  });
  it('comes back from its key alone, as a worker makes it', () => { for (const { l } of landed.slice(0, 12)) expect(landFrom(JSON.parse(JSON.stringify({ name: l.name, seed: l.seed, home: l.home, still: l.still })))).toEqual(l); });
  it('has needs for every land with plans, in order', () => { for (const n of Object.keys(kept)) expect(LANDS).toContain(n); for (const n of LANDS) for (const k of ['star', 'light', 'pull', 'air', 'T', 'wet'] as const) { const r = NEEDS[n][k]; expect([...r].sort((a, b) => a - b)).toEqual([...r]); } });
});

describe('its kinds', () => {
  it('stay near the old plans, and differ from world to world', () => {
    const before = JSON.stringify(kept);
    for (const { l } of landed) for (const s of l.sorts) {
      const was = plansOf(l.name)[s.of]!; expect(s.g.size / was.g.size).toBeGreaterThan(0.35); expect(s.g.size / was.g.size).toBeLessThan(2.6); expect(s.n / was.n).toBeGreaterThan(0.15); expect(s.n / was.n).toBeLessThan(8);
      const p = s.g.plant, q = was.g.plant; if (p && q) { expect(Math.abs(p.axes.length - q.axes.length)).toBeLessThan(2); for (const v of [...p.flesh, p.organ.L, p.axes[0]!.r]) expect(Number.isFinite(v) && v > 0).toBe(true); }
    }
    expect(JSON.stringify(kept)).toBe(before);
    const first = landed.find(x => x.l.name !== 'sel')!.l.name, same = landed.filter(x => x.l.name === first), sizes = new Set(same.map(x => x.l.sorts[0]!.g.size)); expect(sizes.size).toBe(same.length);
  });
  it('gives leaves under a red star less light to send back', () => {
    const p = landed.find(x => plansOf(x.l.name)[0]!.g.plant && !x.p.still)?.l ?? landed[0]!.l, dusk = (star: number) => landFrom({ ...p, name: p.name, seed: 9, home: { ...p.home, star } }).sorts.map(s => s.g.plant?.pigment.dusk ?? 0).reduce((a, b) => a + b, 0);
    expect(dusk(3000)).toBeGreaterThan(dusk(5800) + 0.3);
  });
});

describe('where it stands', () => {
  it('claims only ground that suits it, and no water', () => {
    for (const { l } of landed.slice(0, 30)) {
      const n = l.needs, mid = (r: readonly number[]) => (r[1]! + Math.min(r[2]!, 1)) / 2, good = here({ T: (n.T[1] + n.T[2]) / 2, wet: mid(n.wet), h: n.shore ? 2 : 40 });
      expect(suits(l, good)).toBeGreaterThan(0.9); const lit = ways.filter(d => !l.still || d[0]! > 0.13 && d[0]! < 0.35), dark = ways.filter(d => d[0]! < -0.1); if (l.still && l.name !== 'fungus') for (const d of dark) expect(taken(l, good, d)).toBe(0);
      let sum = 0; for (const d of lit) { const c = taken(l, good, d); expect(c).toBeGreaterThanOrEqual(0); expect(c).toBeLessThanOrEqual(1); sum += c; } expect(sum / lit.length).toBeGreaterThan(0.12); expect(sum / lit.length).toBeLessThan(0.97);
      for (const bad of [{ bank: -3 }, { T: n.T[0] - 1 }, { T: n.T[3] + 1 }, { snow: 1 }, { soil: 0 }]) for (const d of ways.slice(0, 50)) expect(claim(l, { ...good, ...bad }, d)).toBe(0);
      for (const d of lit.slice(0, 200)) { expect(claim(l, good, d)).toBeLessThanOrEqual(n.displaces); const g = groundOf(l, good, d, 2); for (const v of g) { expect(v).toBeGreaterThan(0); expect(v).toBeLessThan(0.9); } l.sorts.forEach((_, q) => { const k = holdsAt(l, q, good, d); expect(k).toBeGreaterThanOrEqual(0); expect(k).toBeLessThanOrEqual(1); }); }
    }
  });
  it('puts the same plants down whatever box asks', () => {
    const { l } = landed.find(x => x.l.sorts.some(s => s.n > 0.05))!, q = l.sorts.findIndex(s => s.n > 0.05), n = l.needs, good = here({ T: (n.T[1] + n.T[2]) / 2, wet: 0.5 * (n.wet[1] + Math.min(1, n.wet[2])), h: n.shore ? 2 : 40 });
    const d0 = ways.find(d => taken(l, good, d) > 0.8)!, dir = (x: number, y: number) => { const v = [d0[0]! + x / 6e6, d0[1]! + y / 6e6, d0[2]!], k = Math.hypot(...v); return v.map(a => a / k); }, at = (x: number, y: number) => ({ ...good, x, y });
    const ask = (box: [number, number, number, number]) => [...plants(l, q, 2, box, at, dir, () => 1)], all = ask([-150, -150, 150, 150]), parts = [ask([-150, -150, 10, 150]), ask([10, -150, 150, 33]), ask([10, 33, 150, 150])].flat(), order = (a: { seed: number }, b: { seed: number }) => a.seed - b.seed;
    expect(all.length).toBeGreaterThan(20); expect(parts.sort(order)).toEqual(all.sort(order));
  });
});

describe('a plant', () => {
  it('is the same twice, stands within the bounds that its placing was told, and has its materials in one order at every fineness', () => {
    const seen = new Set<string>();
    for (const { l } of landed) {
      if (seen.has(l.name) || seen.size > 12) continue; seen.add(l.name); const key = { name: l.name, seed: l.seed, home: l.home, ...l.still && { still: l.still } };
      for (const [q, s] of l.sorts.entries()) {
        if (s.sister || !process.env.WILD_SIZES && (s.g.size > 6 || q > 5)) continue; const f = formOf(key, q, q % FORMS), of = f.shape.of as { cut: { mats: number[] }; cellsM: readonly number[] }; expect(f.shape.mats.every(Number.isFinite)).toBe(true); expect(f.triangles).toBeGreaterThan(0);
        for (const level of [0, 2, 3]) {
          const w = wordsOf(wildMaker, f.shape.of, level), p = new Float32Array(w.words.buffer); let off = 0; for (let i = 0; i < w.words.length; i += 6) for (let c = 0; c < 3; c++) off = Math.max(off, Math.abs(p[i + c]! - f.shape.mid[c]!) - f.shape.half[c]!);
          if (process.env.WILD_SIZES) { console.log(l.name, s.g.id, level, w.index.length / 3, (off / Math.max(...f.shape.half)).toFixed(3), s.g.size.toFixed(2)); continue; }
          expect(off, `${l.name} ${s.g.id} at ${level}, of ${f.shape.half.map(x => x.toFixed(2))}`).toBeLessThan(0.2 * Math.max(...f.shape.half)); expect(w.index.length / 3, l.name).toBeLessThanOrEqual(2e5);
        }
        expect(of.cut.mats.length).toBeLessThan(7);
      }
    }
  }, 300_000);
  it('bounds multi-stem and gilled plants across all six forms and all four fineness levels', () => {
    for (const want of ['salina', 'fungus'] as const) {
      const { l } = landed.find(x => x.l.name === want)!;
      const key = { name: l.name, seed: l.seed, home: l.home, ...l.still && { still: l.still } };
      for (const [q, s] of l.sorts.entries()) {
        if (s.sister || (s.g.plant?.stems ?? 1) < 2) continue;
        for (let form = 0; form < FORMS; form++) {
          const f = formOf(key, q, form);
          for (const level of [0, 1, 2, 3]) {
            const w = wordsOf(wildMaker, f.shape.of, level), p = new Float32Array(w.words.buffer);
            let off = 0;
            for (let i = 0; i < w.words.length; i += 6) for (let c = 0; c < 3; c++) off = Math.max(off, Math.abs(p[i + c]! - f.shape.mid[c]!) - f.shape.half[c]!);
            expect(off, `${l.name} ${s.g.id} form ${form} level ${level}`).toBeLessThan(0.2 * Math.max(...f.shape.half));
          }
        }
      }
    }
  }, 180_000);
});
