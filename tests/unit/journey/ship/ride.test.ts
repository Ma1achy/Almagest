import { describe, expect, it, vi } from 'vitest';
import { down, during, line, told, ways, type Way } from '../../../../src/journey/ship/ride';
import * as transfers from '../../../../src/journey/route/transfer';
import { MANNERS } from '../../../../src/journey/route/choice';
import { obstacles } from '../../../../src/journey/route/clear';
import { len, sub, type Vector3 } from '../../../../src/core/math/vec';
import { paceAt, seams, watch } from '../../../../src/journey/ship/record';
import { fromUnixMs } from '../../../../src/universe/time/clock';
import { figureRiseM } from '../../../../src/makers/land/planet-sites/land/ground/datum-radius';
import { surfaceOf } from '../../../../src/session/deep-field/dated-surface';
import { makeSystem } from '../../../../src/universe/systems/make';
import type { StarSystem } from '../../../../src/universe/systems/record';

const now = fromUnixMs(Date.UTC(2026, 11, 25)), all = Array.from({ length: 14 }, (_, i) => makeSystem({ seed: i + 1, mass: 1, age: 4.6, metals: 0 }));
const pairs = (s: StarSystem): [string, string][] => { const p = s.bodies.filter(b => b.kind === 'planet'), m = s.bodies.find(b => b.kind === 'moon'); return [...(p[0] && p[1] ? [[p[0].id, p[1].id]] : []), ...(p.length > 3 ? [[p.at(-1)!.id, p[1]!.id]] : []), ...(m ? [[m.about!, m.id], [m.id, m.about!]] : [])] as [string, string][]; };
const good = (w: Way) => {
  const W = watch(w.journey), at = Array.from({ length: 1201 }, (_, i) => during(w, W * i / 1200)); expect(W).toBeCloseTo(w.watch, 6);
  const [a, b] = [w.journey.pieces[0]!.t0, w.journey.pieces.at(-1)!.t1]; expect(Math.abs(at[0]!.t - a) / (b - a)).toBeLessThan(1e-6); expect(Math.abs(at.at(-1)!.t - b) / (b - a)).toBeLessThan(1e-6);
  let turn = 0; for (let i = 1; i < at.length; i++) { expect(at[i]!.t).toBeGreaterThanOrEqual(at[i - 1]!.t); turn = Math.max(turn, len(sub(at[i]!.look, at[i - 1]!.look))); }
  for (const x of at) expect([...x.at, ...x.look, ...x.up, x.t, x.rate, x.speed].every(Number.isFinite)).toBe(true); return turn;
};
describe('ways to travel', () => {
  it('lead from world to world and moon, join without a jump, touch nothing and turn the eye softly', () => {
    const attempts = vi.spyOn(transfers, 'transfer');
    // source: journey/route/choice.ts tries six durations per manner and twelve departures for a waiting journey.
    const limit = MANNERS.reduce((sum, m) => sum + 6 * (m.waits ? 12 : 1), 0);
    let asked = 0, had = 0, worst = 0; const names = new Set<string>();
    for (const s of all) for (const [a, b] of pairs(s)) {
      asked++;
      const radiusM = s.bodies.find(x => x.id === a)!.radius;
      attempts.mockClear();
      const l = ways(s, now, a, 3 * radiusM, b);
      expect(attempts.mock.calls.length).toBeGreaterThan(0);
      expect(attempts.mock.calls.length, `${s.spec.seed} ${a} to ${b}`).toBeLessThanOrEqual(limit);
      if (l.length) had++;
      for (const w of l) { names.add(w.name); const j = seams(w.journey, w.sys); expect(j.place, `${s.spec.seed} ${a} ${b} ${w.name}`).toBeLessThan(10); expect(j.speed).toBeLessThan(.02); expect(obstacles(w.sys, w.journey.pieces, { rings: true }).filter(h => h.room < 0)).toEqual([]); worst = Math.max(worst, good(w)); }
    }
    attempts.mockRestore();
    console.log({ asked, had, worst }, [...names]);
    expect(had / asked).toBeGreaterThan(.7); expect(worst).toBeLessThan(.03);
  });
  it('says what happens on the way, and ends at the world', () => {
    const s = all.find(x => ways(x, now, pairs(x)[0]![0], 2e7, pairs(x)[0]![1]).length)!, [a, b] = pairs(s)[0]!, w = ways(s, now, a, 2e7, b)[0]!, e = told(w); expect(e.some(x => x.kind === 'burn' || x.kind === 'leave')).toBe(true); expect(e.every(x => x.says.length > 3)).toBe(true);
    const own = line(w, b), B = s.bodies.find(x => x.id === b)!; expect(len(own.at(-1)!) / B.radius).toBeLessThan(300);
    expect(paceAt(w.journey, w.watch / 2).rate).toBeGreaterThan(paceAt(w.journey, .5).rate);
  });
  it('comes down to rest on the ground, by day, at the height of the ground there', () => {
    let n = 0; for (const s of all) for (const b of s.bodies.filter(x => (x.kind === 'planet' || x.kind === 'moon') && !['giant', 'neptune'].includes(x.make)).slice(0, 3)) {
      const w = down(s, now, b.id, [b.radius * 2, b.radius * .6, b.radius * .3] as Vector3, () => 1200, 1.7); if (!w) continue; n++;
      const j = seams(w.journey, w.sys); expect(j.place).toBeLessThan(1); expect(j.speed).toBeLessThan(.05); const last = line(w, b.id).at(-1)!;
      // source: kinds/land/planet/land/ground/gives.ts, the ground tells its relief over the figure of its world
      const figureM = figureRiseM(surfaceOf(s, b, now).land?.datum, b.radius, [Math.cos(w.lat) * Math.cos(w.lon), Math.cos(w.lat) * Math.sin(w.lon), Math.sin(w.lat)]); expect(len(last) - b.radius - figureM).toBeCloseTo(1201.7, 0);
      const g = w.sys.spot(b.id, w.lat, w.lon, 1201.7 + figureM, w.lasts); expect(len(sub(g.r, last))).toBeLessThan(5); good(w);
    }
    expect(n).toBeGreaterThan(15);
  });
});
