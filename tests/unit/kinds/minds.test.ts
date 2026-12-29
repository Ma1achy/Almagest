/** Herds and hunts whose every moment is asked for directly (src/fauna/minds): the wasm gives the bits that the same Rust gives outside it, by a jump, by waiting and backwards. minds.old.json is what examples/print.rs says. */
import { expect, it } from 'vitest';
import old from './minds.old.json';
import { DAY_S, GROUPS, MINDS, YEAR_S, companyAt, heightAt, huntsOf, mindsCore, poseAt } from '../../../src/fauna/minds/minds';

it('says the same as outside, however a moment is reached', () => {
  expect(old).toHaveLength(15);
  for (const [kind, year, seed, want] of old as [number, number, number, string][]) for (const how of [0, 1, 2]) expect(BigInt.asUintN(64, mindsCore.ask(c => c.fingerprint(kind, BigInt(year), BigInt(seed), how))).toString(16).padStart(16, '0'), `${['herd', 'hunt', 'flock', 'leaves', 'gust'][kind]} in year ${year}, way ${how}`).toBe(want);
}, 300_000);
it('has its groups there, on the ground, none on another', () => {
  const t = 3 * YEAR_S + 100 * DAY_S + 3 * 7200 + 75;
  for (const kind of MINDS.slice(0, 3)) for (let g = 0; g < GROUPS[kind]; g++) {
    const all = companyAt(9, kind, g, t); if (kind === 'deer') expect(all.length).toBeGreaterThan(12); expect(all.length).toBeGreaterThan(0);
    for (const a of all) { expect(a.p[2]).toBeCloseTo(heightAt(9, a.p[0], a.p[1]), 9); expect(a.high).toBeGreaterThan(0.2); expect(a.high).toBeLessThan(1); expect(a.born).toBeLessThanOrEqual(3); }
    for (const a of all) for (const b of all) if (a.slot < b.slot) expect(Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1])).toBeGreaterThan(0.3);
  }
}, 120_000);
it('nobody jumps from one picture to the next', () => {
  const t = 3 * YEAR_S + 100 * DAY_S + 3 * 7200; let last = companyAt(9, 'deer', 0, t);
  for (let i = 1; i <= 60; i++) { const now = companyAt(9, 'deer', 0, t + i / 30); for (const a of now) { const b = last.find(x => x.slot === a.slot)!; expect(Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1])).toBeLessThan(14 / 30); } last = now; }
}, 120_000);
it('a body stands over its place on four feet', () => {
  const t = 3 * YEAR_S + 100 * DAY_S + 3 * 7200 + 75, a = companyAt(9, 'deer', 0, t)[0]!, f = poseAt(9, 'deer', 0, a.slot, t);
  expect(Math.hypot(f.trunk[0] - a.p[0], f.trunk[1] - a.p[1])).toBeLessThan(0.6); expect(f.legs).toHaveLength(4); for (const l of f.legs) if (l.down) expect(l.foot[2] - heightAt(9, l.foot[0], l.foot[1])).toBeLessThan(0.08);
}, 120_000);
it('a hunt that is planned to end in a catch does', () => {
  const h = huntsOf(9, 3).find(x => x.caught)!; expect(h).toBeDefined(); const end = h.atS + 60; const prey = companyAt(9, 'deer', h.herd, end).find(a => a.slot === h.prey), hunter = companyAt(9, 'hunter', h.hunters, end)[0]!;
  if (prey) expect(Math.hypot(prey.p[0] - hunter.p[0], prey.p[1] - hunter.p[1])).toBeLessThan(12);
}, 120_000);
