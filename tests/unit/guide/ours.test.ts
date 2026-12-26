import { expect, it } from 'vitest';
import { bodyOfPage, ourSystem, ourSystems } from '../../../src/guide/ours';
import { faults } from '../../../src/guide/record';
import { writer } from '../../../src/guide/text/maker';
import { makeSystem } from '../../../src/universe/systems/make';
import { DAY, periodOf } from '../../../src/universe/systems/record';

const all = Array.from({ length: 200 }, (_, i) => makeSystem({ seed: i + 1, mass: .4 + (i + 1) % 7 * .2, age: 4.6, metals: 0, ...((i + 1) % 5 === 0 ? { stars: 2 } : {}) }));
it('writes a sound guide of every star system of ours, each page about the body it names', () => {
  let belts = 0;
  for (const s of all) {
    const g = ourSystem(s, 'x', 'Star', id => 'N' + id)!; expect(faults(g), String(s.spec.seed)).toEqual([]); const w = writer(g);
    for (const p of g.pages) {
      expect(w.page(p.id).map(q => q.text).join(' '), p.id).not.toMatch(/undefined|NaN|Infinity|[{}]/); if (p.kind === 'belt') { belts++; continue; }
      const b = bodyOfPage(s, p.id)!; expect(b, p.id).toBeDefined(); if (/\/p\d+(\/m\d+)?$/.test(p.id)) expect(p.name).toBe('N' + b.id);
      for (const f of p.facts) if (f.key === 'year' || f.key === 'moon-round') expect(Number(f.v.days) * DAY / periodOf(s, b.id)).toBeCloseTo(1, 9);
    }
    expect(g.pages.filter(p => p.kind === 'belt').length).toBe(s.belts.length);
  }
  expect(belts).toBeGreaterThan(100);
});
it('claims no life, no people and no fires, which our record does not hold', () => { for (const s of all.slice(0, 40)) for (const p of ourSystem(s, 'x', 'Star', id => id)!.pages) { expect(['sun', 'second sun', 'moon', 'rings', 'belt'].includes(p.kind) || / world$|giant$/.test(p.kind), p.kind).toBe(true); expect(p.facts.some(f => f.key === 'fires')).toBe(false); } });
it('gives every world and moon round any of the suns one page, and each sun one', () => {
  let more = 0; for (const s of all) { const l = ourSystems(s, 'x', 'Star', id => 'N' + id); if (l.length > 1) more++; for (const g of l) expect(faults(g), String(s.spec.seed)).toEqual([]); const told = l.flatMap(g => g.pages).filter(p => p.kind !== 'belt' && p.kind !== 'rings').map(p => bodyOfPage(s, p.id)!.id); expect(new Set(told).size).toBe(told.length); for (const b of s.bodies.filter(x => x.kind === 'planet' && x.orbit)) expect(told, s.spec.seed + ' ' + b.id).toContain(b.id); }
  expect(more).toBeGreaterThan(5);
});
