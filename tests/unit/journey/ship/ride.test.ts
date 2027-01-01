import { describe, expect, it, vi } from 'vitest';
import { down, during, line, told, ways, type Way } from '../../../../src/journey/ship/ride';
import * as transfers from '../../../../src/journey/route/transfer';
import { MANNERS } from '../../../../src/journey/route/choice';
import { obstacles } from '../../../../src/journey/route/clear';
import { add, len, scale, sub, type Vector3 } from '../../../../src/core/math/vec';
import { paceAt, seams, watch } from '../../../../src/journey/ship/record';
import { fromUnixMs, SECOND } from '../../../../src/universe/time/clock';
import { makeSystem } from '../../../../src/universe/systems/make';
import { figureRiseM } from '../../../../src/makers/land/planet-sites/land/ground/datum';
import { surfaceOf } from '../../../../src/session/deep-field/dated-surface';
import { endsOf } from '../../../../src/makers/land/planet-sites/land/ground/relief';
import { systemOf } from '../../../../src/journey/worlds/bodies';
import { isSmallBody } from '../../../../src/universe/systems/record';
import { worldPart } from '../../../../src/session/star-systems/world';
import type { StarSystem } from '../../../../src/universe/systems/record';

const atSeconds = (s: number) => now + BigInt(Math.round(s * Number(SECOND))), axesOf = ({ x, y, z }: { x: Vector3; y: Vector3; z: Vector3 }): [Vector3, Vector3, Vector3] => [x, y, z];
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
    let n = 0, flattened = 0; for (const s of all) for (const b of s.bodies.filter(x => (x.kind === 'planet' || x.kind === 'moon') && !['giant', 'neptune'].includes(x.make)).slice(0, 3)) {
      const w = down(s, now, b.id, [b.radius * 2, b.radius * .6, b.radius * .3] as Vector3, () => 1200, 1.7); if (!w) continue; n++;
      const j = seams(w.journey, w.sys); expect(j.place).toBeLessThan(1); expect(j.speed).toBeLessThan(.05); const last = line(w, b.id).at(-1)!, at = [Math.cos(w.lat) * Math.cos(w.lon), Math.cos(w.lat) * Math.sin(w.lon), Math.sin(w.lat)] as Vector3;
      // source: the ground tells its relief over the figure of its world, and stands at the radius of the figure plus that
      const levelM = figureRiseM(surfaceOf(s, b, now).land?.datum, b.radius, at); flattened += +(Math.abs(levelM) > 100); const from = w.sys.middle(b.id, w.sys.ground(b.id, w.lasts)) ?? [0, 0, 0]; expect(len(sub(last, from)) - b.radius - levelM).toBeCloseTo(1201.7, 0);
      const g = w.sys.spot(b.id, w.lat, w.lon, 1201.7, w.lasts); expect(len(sub(g.r, last))).toBeLessThan(5); good(w);
    }
    expect(n).toBeGreaterThan(15); expect(flattened).toBeGreaterThan(0);
  });
  it('lands on the ground of a small body where it is drawn, whose shape has not its middle where its mass has', () => {
    let n = 0, aside = 0;
    for (const s of all) for (const b of s.bodies.filter(x => x.kind !== 'star' && isSmallBody(x)).slice(0, 3)) {
      const w = down(s, now, b.id, [b.radius * 3, b.radius, b.radius * .3], () => 100, 2); if (!w) continue; n++;
      const t = atSeconds(w.lasts), drawn = worldPart(s, b, scale(line(w, b.id).at(-1)!, -1), axesOf(w.sys.ground(b.id, w.lasts)), t), { lat, lon } = w;
      const out = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)], [x, y, z] = axesOf(w.sys.ground(b.id, w.lasts));
      const ground = [0, 1, 2].map(k => (b.radius + 102) * (out[0]! * x[k]! + out[1]! * y[k]! + out[2]! * z[k]!)) as Vector3;
      expect(len(add(ground, drawn.position as Vector3)), `${s.spec.seed} ${b.id}`).toBeLessThan(1); aside = Math.max(aside, len(w.sys.get(b.id).middle!));
      const j = seams(w.journey, w.sys); expect(j.place).toBeLessThan(1); expect(j.speed).toBeLessThan(.05);
    }
    expect(n).toBeGreaterThan(5); expect(aside).toBeGreaterThan(100);
  });
  it('reckons the sea level of every world as its ground does, round worlds, flattened ones and small bodies alike', () => {
    const ways: Vector3[] = [[1, 0, 0], [0, 0, 1], [.48, .6, .64]], counts = { flattened: 0, small: 0 };
    for (const s of all) { const sys = systemOf(s, now); for (const b of s.bodies.filter(x => x.kind !== 'star' && !['giant', 'neptune'].includes(x.make))) {
      const { land } = surfaceOf(s, b, now); if (!land) continue;
      counts.flattened += +!!land.datum; counts.small += +!!land.small;
      for (const way of ways) expect(sys.riseM(b.id, way), `${s.spec.seed} ${b.id}`).toBeCloseTo(figureRiseM(land.datum, b.radius, way), 3);
      if (land.small) expect(sys.clear(b.id)).toBeGreaterThanOrEqual(b.radius + endsOf(land, b.radius).top - 1e-6);
    } }
    expect(counts.flattened).toBeGreaterThan(5); expect(counts.small).toBeGreaterThan(5);
  });
});
