import { describe, expect, it, vi } from 'vitest';
import { rootOf, systemOf, worldsOf } from '../../../../src/journey/worlds/bodies';
import { System, type World } from '../../../../src/journey/worlds/system';
import { len, sub, type Vector3 } from '../../../../src/core/math/vec';
import { transfer } from '../../../../src/journey/route/transfer';
import { pieces } from '../../../../src/journey/ship/fly';
import { seams } from '../../../../src/journey/ship/record';
import { fromUnixMs, steps, YEAR_S } from '../../../../src/universe/time/clock';
import { makeSystem } from '../../../../src/universe/systems/make';
import { places, turnOf } from '../../../../src/universe/systems/orbits/orbit';

const all = Array.from({ length: 80 }, (_, i) => makeSystem({ seed: i + 1, mass: 1, age: 4.6, metals: 0, ...(i % 4 === 3 ? { stars: 2 } : {}) }));
describe('the worlds a journey moves among', () => {
  it('stand where the star system has them, at any date', () => {
    let worst = 0, moons = 0, pairs = 0, example = '';
    for (const s of all) for (const ms of [0, Date.UTC(2026, 11, 25), Date.UTC(9000, 1, 1)]) {
      const now = fromUnixMs(ms), sys = systemOf(s, now), root = rootOf(sys), at = places(s, now), o = at.get(root)!; pairs += s.pairs.length;
      for (const b of s.bodies) {
        const want = sub(at.get(b.id)!, o) as Vector3, is = sys.from(root, b.id, 0).r;
        if (b.kind === 'moon') moons++;
        const error = len(sub(is, want)) / Math.max(b.radius, 1e-9 * len(want));
        if (error > worst) {
          worst = error;
          const twins = s.bodies.filter(other => other.twin && (other.about === b.id || other.id === b.id));
          example = `seed ${s.spec.seed}, ${b.id}, Unix ms ${ms}, twins ${twins.map(twin => twin.id).join(', ')}`;
        }
      }
    }
    expect(moons).toBeGreaterThan(50); expect(pairs).toBeGreaterThan(10); expect(worst, example).toBeLessThan(.02);
  });
  it('turn as the star system turns them', () => {
    for (const s of all) { const now = fromUnixMs(Date.UTC(2031, 4, 6)), sys = systemOf(s, now); for (const b of s.bodies) { const g = sys.ground(b.id, 0), t = turnOf(s, b, now); [g.x, g.y, g.z].forEach((v, i) => expect(len(sub(v, t[i]!)), `${s.spec.seed} ${b.id} ${i}`).toBeLessThan(1e-6)); } }
  });
  it('does not use host logarithms or powers to build atmospheric and orbital limits', () => {
    const expected = all.map(worldsOf);
    const pow = vi.spyOn(Math, 'pow'), log = vi.spyOn(Math, 'log');
    const built = all.map(worldsOf);
    const calls = pow.mock.calls.length + log.mock.calls.length;
    pow.mockRestore(); log.mockRestore();
    expect(calls).toBe(0);
    expect(built).toEqual(expected);
  });
  it('uses adjacent clock steps for both body positions and their ground axes', () => {
    const star: World = { id: 'star', name: 'Star', kind: 'star', parent: null, mu: 1e20, radius: 1e9, reach: Infinity, pole: [0, 0, 1] };
    const body: World = { ...star, id: 'planet', name: 'Planet', kind: 'planet', parent: star.id, day: YEAR_S,
      orbit: { a: 1e12, e: 0, inc: 0, node: 0, peri: 0, turn: 0, period: YEAR_S } };
    const sys = new System([star, body]), at = steps(YEAR_S);
    expect(sys.from(star.id, body.id, at + 1n).r).not.toEqual(sys.from(star.id, body.id, at).r);
    expect(sys.ground(body.id, at + 1n).x).not.toEqual(sys.ground(body.id, at).x);
  });
  it('can be flown between, with no jump on the way', () => {
    let flown = 0;
    for (const s of all.slice(0, 12)) {
      const now = fromUnixMs(Date.UTC(2026, 11, 25)), sys = systemOf(s, now), p = s.bodies.filter(b => b.kind === 'planet' && b.about === s.bodies[0]!.id); if (p.length < 2) continue;
      const [a, b] = p as [typeof p[0], typeof p[0]], A = sys.get(a.id), B = sys.get(b.id), T = (A.orbit!.period + B.orbit!.period) / 4, r = transfer(sys, { from: { world: a.id, q: sys.clear(a.id) * 1.1, pole: A.pole }, to: { world: b.id, q: sys.clear(b.id) * 1.1, pole: B.pole }, leave: 0, arrive: T, pole: [0, 0, 1] });
      if (!r) continue; flown++; const j = seams({ pieces: pieces(sys, r, 3000, 3000) }, sys); expect(j.place, s.spec.seed + '').toBeLessThan(1); expect(j.speed).toBeLessThan(1e-3);
    }
    expect(flown).toBeGreaterThan(5);
  });
});
