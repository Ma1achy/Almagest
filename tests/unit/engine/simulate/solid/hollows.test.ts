import { expect, it } from 'vitest';
import { direction, nodeAt } from '../../../../../src/core/math/geometry/cube';
import { add, along, dot, mul, sub, unit, type Vector3 } from '../../../../../src/engine/simulate/solid/geometry/vec';
import type { Relief } from '../../../../../src/engine/simulate/solid/ground/triangles';
import { SKIN, Space, type Body } from '../../../../../src/engine/simulate/solid/space';
import { STAND, STILL, bodyOf, step, visitor } from '../../../../../src/engine/simulate/solid/visitor';
import { compass } from '../../../../../tools/measure/solid/worlds';

const R = 6.371e6, mid = unit([0.4, 0.55, 0.5]), [E, N] = compass(mid);
const hillM = (x: number) => 14 * (1 - Math.exp(-((Math.max(x, 0) / 9) ** 2)));
const relief: Relief = { radiusM: R, most: 14, least: 0, top: () => 14, block: 1, heights: (face, level, x0, y0, n) => Float64Array.from({ length: (n + 1) ** 2 }, (_, k) => {
  const d = direction(face, nodeAt(level, x0 + k % (n + 1)), nodeAt(level, y0 + Math.floor(k / (n + 1))));
  return dot(d, mid) < 0.5 ? 0 : hillM(dot(d, E) * R);
}) };
const p = (x: number, y: number, h: number): Vector3 => add(mul(mid, R + h), add(mul(E, x), mul(N, y)));
const tube = (a: Vector3, b: Vector3, ra = 1.6, rb = ra) => ({ form: 'cone' as const, what: 'cave', a, b, ra, rb });
// a way in from the open, one that turns off it at a corner, one a quarter of a metre higher, and an end that narrows to less than a man
const space = new Space({ relief, caves: [{ c: p(30, 0, 1), r: 50, hollows: [
  tube(p(-1, 0, 1.4), p(30, 0, 1.4)), tube(p(15, 0, 1.4), p(15, 14, 1.4)), tube(p(30, 0, 1.65), p(44, 0, 1.65)), tube(p(44, 0, 1.65), p(60, 0, 1.65), 1.6, 0.5)] }] });

/** The same way in steps of half a millimetre, with all ground and walls asked for at each: where the body first touches what it moves into, and how far it got into it by the end. */
function slowly(from: Vector3, u: Vector3, L: number, body: Body) {
  let deepM = 0;
  for (let t = 0; t <= L; t += 0.0005) {
    let touches = false;
    space.nearest(along(from, u, t), body, 0.01, (gapM, n) => {
      if (dot(n, u) >= -1e-9) return;
      deepM = Math.max(deepM, SKIN - gapM);
      if (gapM - SKIN <= 1e-4) touches = true;
    });
    if (touches) return { at: t, deepM };
  }
  return { at: undefined, deepM };
}

const places = { 'at the mouth': [0.5, 0, -.2], 'at the corner': [15, 1.2, -.2], 'past the corner': [15, 6, -.2], 'at the rise': [29.9, 0, -.2], 'in the narrowing': [49, 0, .4] } as const;
const bodies = { 'a man': { r: 0.28, tall: 1.21, up: mid }, 'a ball': { r: 0.25, tall: 0, up: mid } } as const;
it.each(Object.keys(places).flatMap(where => Object.keys(bodies).map(who => [who, where] as const)))('stops %s %s where small steps stop it', (who, where) => {
  const [x0, y0, floorM] = places[where as keyof typeof places], body = bodies[who as keyof typeof bodies];
  let seed = 7, met = 0, most = 0, ways = 0, free = 0;
  const chance = () => (seed = seed * 48271 % 2147483647) / 2147483647;
  for (let n = 0; n < 4000 && (met < 6 || free < 4); n++) {
    const from = p(x0 + 2 * (chance() - .5), y0 + 2.2 * (chance() - .5), floorM + 0.1 + body.r + 1.5 * chance() * Number(!body.tall) + 0.3 * chance());
    if (!space.fits(from, body)) continue;
    const u = unit(add(add(mul(E, chance() - .5), mul(N, chance() - .5)), mul(mid, chance() - .5))), L = .6, fast = space.sweep(from, mul(u, L), body);
    // a way that is free all along costs the most to follow slowly, so some of them stand for the rest
    if (fast ? met >= 6 : free >= 8) continue;
    ways++;
    const slow = slowly(from, u, L, body);
    if (fast && slow.at !== undefined) { met++; most = Math.max(most, Math.abs(fast.t * L - slow.at)); continue; }
    if (!fast && slow.at === undefined) { free++; continue; }
    // one that only grazes may be told by either, for neither goes into the wall
    expect(fast, `${n}: stopped with nothing there`).toBeUndefined();
    const end = space.nearest(along(from, u, L), body, 1);
    expect(end!.gap, `${n}: went on into the wall`).toBeGreaterThan(-SKIN);
  }
  console.log(who, where, { ways, met, free, mostMm: 1000 * most });
  expect(met).toBe(6);
  expect(free).toBeGreaterThan(3);
  expect(most, 'm').toBeLessThan(.0026);
}, 60_000);

const east = (at: Vector3) => dot(sub(at, p(0, 0, 0)), E), north = (at: Vector3) => dot(sub(at, p(0, 0, 0)), N);
const gone = (from: Vector3, seconds: number, turnsAtM = Infinity) => {
  const v = visitor(add(from, mul(mid, STAND + .01)), E), w = { space, gravity: 9.81 };
  let deepest = Infinity, turned = false;
  for (let k = 0; k < 120 * seconds; k++) {
    if (!turned && east(v.eye) > turnsAtM) { turned = true; v.ahead = N; }
    step(w, v, { ...STILL, ahead: 1 });
    const b = bodyOf(v);
    deepest = Math.min(deepest, space.nearest(b.p, b.body, 1)?.gap ?? 1);
  }
  return { x: east(v.eye), y: north(v.eye), deepest };
};
it('lets one walk over a low rise and as far into a narrowing as one fits, and round a corner', () => {
  const in_ = gone(p(22, 0, 0), 26), corner = gone(p(10, 0, 0), 12, 15);
  console.log({ in_, corner });
  expect(in_.x, 'over the rise and into the narrowing').toBeGreaterThan(46);
  expect(in_.x, 'not into its narrow end').toBeLessThan(57);
  expect(corner.y, 'round the corner').toBeGreaterThan(8);
  for (const { deepest } of [in_, corner]) expect(deepest, 'never into a wall').toBeGreaterThan(-.005);
}, 60_000);
