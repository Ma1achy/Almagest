import { describe, expect, it } from 'vitest';
import { nodeAt, direction } from '../../../../../src/core/math/geometry/cube';
import { fromKeys, Hands } from '../../../../../tools/measure/solid/controls';
import { Ground, type Matter, type Relief } from '../../../../../src/engine/simulate/solid/ground/triangles';
import { gap, gapLine, out, upright, type Shape } from '../../../../../src/engine/simulate/solid/geometry/shapes';
import { Space, group, type Contents, type Mover } from '../../../../../src/engine/simulate/solid/space';
import { CROUCH, STAND, STILL, advance, between, bodyOf, gait, nearLimit, step, stepOf, viewOf, visitor, type Visitor, type Wish, type World } from '../../../../../src/engine/simulate/solid/visitor';
import { add, along, cross, dot, flat, len, mul, sub, unit, type Vector3 } from '../../../../../src/engine/simulate/solid/geometry/vec';
import { MadeRelief, compass, forest, moon, planet, roll, values, village } from '../../../../../tools/measure/solid/worlds';
import { WORLDS, chances, run } from '../../../../../tools/measure/solid/paths';

const mid = unit([0.4, 0.55, 0.5]), bits = (s: unknown) => JSON.stringify(s);
function place(f: (x: number, y: number) => number, most: number, least: number, o: Partial<Relief> & { R?: number; at?: Vector3 } = {}): Relief {
  const R = o.R ?? 6.371e6, m = o.at ?? mid, [E, N] = compass(m), h = (d: Vector3) => dot(d, m) < 0.5 ? 0 : f(dot(d, E) * R, dot(d, N) * R);
  return {
    radiusM: R,
    most,
    least,
    top: () => most,
    block: 1,
    heights: (face, level, x0, y0, n) => {
      const a = new Float64Array((n + 1) ** 2);
      for (let y = 0; y <= n; y++) for (let x = 0; x <= n; x++) a[y * (n + 1) + x] = h(direction(face, nodeAt(level, x0 + x), nodeAt(level, y0 + y)));
      return a;
    },
    ...o };
}
const at = (r: Relief, x: number, y: number, m = mid): Vector3 => { const [E, N] = compass(m); return unit(add(mul(m, r.radiusM), add(mul(E, x), mul(N, y)))); };
const world = (c: Contents, gravity = 9.81, more: Partial<World> = {}): World => ({ space: new Space(c), gravity, ...more });
const stand = (w: World, d: Vector3, ahead = compass(d)[0], over = 0.01): Visitor => visitor(mul(d, w.space.contents.relief.radiusM + w.space.ground.height(d) + STAND + over), ahead);
const go = (w: World, v: Visitor, seconds: number, wish: Partial<Wish> = {}, each?: (v: Visitor) => void) => {
  for (let k = 0; k < Math.round(seconds * 120); k++) { step(w, v, { ...STILL, ...wish }); each?.(v); }
  return v;
};
const alt = (w: World, v: Visitor) => len(v.eye) - w.space.contents.relief.radiusM;
const over = (w: World, v: Visitor) => alt(w, v) - w.space.ground.height(unit(v.eye));

const rough = () => new MadeRelief({ seed: 11, radiusM: 6.371e6, waves: roll(11, 60, 3, 5) });

describe('distances', () => {
  const m = upright(unit([0.3, 0.2, 0.9]), [1, 0, 0]), shapes: Shape[] = [
    { form: 'ball', what: 'a', c: [1, 2, 3], r: 0.8 }, { form: 'cone', what: 'b', a: [0, 0, 0], b: [1, 2, 4], ra: 0.9, rb: 0.2 },
    { form: 'box', what: 'c', c: [1, 0, 0], turn: m, half: [1, 0.4, 2] }, { form: 'egg', what: 'd', c: [0, 1, 0], turn: m, half: [2, 0.5, 1.1] }];
  it('are true: no nearer point is inside, and the nearest is on the surface', () => {
    const r = chances(4);
    for (const s of shapes) for (let n = 0; n < 300; n++) {
      const p: Vector3 = [8 * r() - 4, 8 * r() - 4, 8 * r() - 4], g = gap(s, p), w = [...out] as Vector3;
      expect(len(w)).toBeCloseTo(1, 9);
      expect(Math.abs(gap(s, along(p, w, -g)))).toBeLessThan(1e-6);
      if (g > 0) for (let k = 0; k < 20; k++) { const d = unit([r() - 0.5, r() - 0.5, r() - 0.5]); expect(gap(s, along(p, d, g * 0.999))).toBeGreaterThan(0); }
    }
  });
  it('of an upright body are the least along its line', () => {
    const r = chances(5), up = unit([0.2, -0.1, 1]);
    for (const s of shapes) for (let n = 0; n < 100; n++) {
      const p: Vector3 = [6 * r() - 3, 6 * r() - 3, 6 * r() - 3]; let least = Infinity;
      for (let k = 0; k <= 200; k++) least = Math.min(least, gap(s, along(p, up, k / 200 * 1.4)));
      const g = gapLine(s, p, up, 1.4); expect(g).toBeLessThan(least + 1e-5); expect(g).toBeGreaterThan(least - 0.01);
    }
  });
});

describe('the ground', () => {
  it('has no gap between cells, blocks and faces of the cube', () => {
    const g = new Ground(new MadeRelief({ seed: 2, radiusM: 900, waves: roll(2, 300, 30, 5) }));
    let most = 0;
    for (const [a, b] of [[[1, 1, 0.2], [1, 0.98, 0.21]], [[1, 1, 1], [0.99, 1, 1.02]], [[-1, 0.3, 1], [-0.97, 0.3, 1]]] as [Vector3, Vector3][]) {
      let last = NaN;
      for (let k = -200; k <= 200; k++) { const h = g.height(unit(add(mul(a, 1 - k / 200), mul(b, k / 200))));
      if (last === last) most = Math.max(most, Math.abs(h - last));
      last = h; }
    }
    expect(most).toBeLessThan(0.3);
  });
  it('is never higher than its own bound says', () => {
    const r = chances(6);
    for (const c of [planet(), moon(), forest()]) {
      const s = new Space(c), R = c.relief.radiusM;
      for (let n = 0; n < 1500; n++) {
        const d = unit([r() - 0.5, r() - 0.5, r() - 0.5]),
          reach = 10 ** (4 * r()),
          t = c.relief.top(d, reach),
          [E, N] = compass(d),
          a = 6.28 * r(),
          q = unit(add(mul(d, R), add(mul(E, Math.cos(a) * reach * r()), mul(N, Math.sin(a) * reach * r()))));
        expect(s.ground.height(q)).toBeLessThanOrEqual(t + 1e-9);
      }
    }
  });
});

describe('no speed goes through', () => {
  for (const [name, make, m, spread] of WORLDS) it(`${name}: random ways, a metre to a light year`, () => {
    const N = name === 'live' ? 150 : 2000, t = run(name, make(), N, 77, m, spread);
    expect(t.through).toBe(0); expect(t.early).toBe(0); expect(t.touched).toBeGreaterThan(0.35 * N); expect(t.short / t.ways).toBeLessThan(0.05);
  });
  it('a world without ground nearby costs a root and no more', () => {
    const s = new Space(planet()); s.sweep([1e12, 0, 0], [0, 1e13, 0], { r: 0.3, tall: 1, up: [1, 0, 0] });
    expect(s.count).toEqual({ balls: 0, pieces: 0, triangles: 0, shapes: 0 });
  });
});

describe('walking', () => {
  it('is the same at 30, 60, 120 and uneven frame times', () => {
    const hands = new Hands();
    hands.say(1, { ...STILL, ahead: 1 });
    hands.say(200, { ...STILL, ahead: 1, turn: 0.5, run: true });
    hands.say(500, { ...STILL, ahead: 1, jump: true });
    hands.say(520, { ...STILL, ahead: 0.5, aside: 1 });
    hands.say(800, { ...STILL, fly: true, rise: 1, ahead: 1 });
    hands.say(1000, { ...STILL, ahead: 1, tilt: -0.6 });
    hands.say(1100, { ...STILL, land: true });
    const r = chances(9),
      one = (frames: () => number) => {
        const w = world({ ...forest() }, 9.81, { air: 1.2 }), v = stand(w, mid);
        let t = 0n;
        while (stepOf(t) < 1500) { t += BigInt(Math.round(frames() * 2 ** 32)); advance(w, v, Math.min(stepOf(t), 1500), k => hands.at(k)); }
        return bits(v);
      };
    const a = one(() => 1 / 120); for (const f of [() => 1 / 60, () => 1 / 30, () => 0.001 + 0.2 * r() ** 3]) expect(one(f)).toBe(a);
  });
  it('stands on a slope without a tremor: not a bit changes', () => {
    const relief = place(x => 0.6 * x, 200, -200), w = world({ relief }), v = stand(w, at(relief, 5, 3)); go(w, v, 2);
    const { step: a, ...was } = v, before = bits(was); expect(v.rest).toBe(true);
    go(w, v, 5, {}, s => { const { step: b, ...now } = s; void b; expect(bits(now)).toBe(before); }); void a;
  });
  it('slides down what is too steep, and on ice down what is not', () => {
    for (const [rise, matter, slides] of [
      [0.6, undefined, false],
      [1.3, undefined, true],
      [0.3, { what: 'ice', hold: 0.1, slide: 0.04 }, true],
      [0.55, { what: 'scree', hold: 0.5, slide: 0.45 }, true]
    ] as [number, Matter | undefined, boolean][]) {
      const relief = place(x => rise * x, 400, -400, matter ? { matter: () => matter } : {}), w = world({ relief }), v = stand(w, at(relief, 5, 3)), h = alt(w, v);
      go(w, v, 3);
      if (slides) expect(alt(w, v)).toBeLessThan(h - 0.5); else expect(alt(w, v)).toBeGreaterThan(h - 0.05);
      expect(over(w, v)).toBeGreaterThan(1.4);
    }
  });
  it('goes up steps, not up walls, and off a ledge', () => {
    const [E, N] = compass(mid),
      R = 6.371e6,
      box = (x: number, h: number, half: number, what: string): Shape => ({ form: 'box', what, c: add(mul(mid, R + h / 2), mul(E, x)), turn: [E, N, mid], half: [half, 3, h / 2] });
    const w = world({ relief: place(() => 0, 0, 0), groups: [group('stairs', [box(3, 0.3, 1, 'step'), box(3.5, 0.6, 0.6, 'step'), box(8, 2, 1, 'wall')])] }), v = stand(w, mid, E);
    let top = 0; go(w, v, 3.4, { ahead: 1 }, s => { top = Math.max(top, alt(w, s)); });
    expect(top).toBeGreaterThan(STAND + 0.55);
    go(w, v, 6, { ahead: 1 });
    expect(alt(w, v)).toBeLessThan(STAND + 0.01);
    const x = dot(sub(v.eye, mul(mid, R)), E);
    expect(x).toBeGreaterThan(6.6);
    expect(x).toBeLessThan(7);
  });
  it('round a small moon comes back to where it began, over both poles, with a level horizon and no jolt', () => {
    const relief = new MadeRelief({ seed: 3, radiusM: 120, waves: [{ l: 60, a: 0.6 }] }),
      w = world({ relief }, 0.4),
      d = unit([1, 0.02, 0.01]),
      v = stand(w, d, [0, 0, 1]),
      from = v.eye;
    go(w, v, 1);
    let far = 0, jolt = 0, tilt = 0, back = Infinity, last = v.ahead, poles = 0;
    go(
      w,
      v,
      700,
      { ahead: 1 },
      s => {
        const q = len(sub(s.eye, from));
        if (q > 100) far = Math.max(far, q);
        if (far > 200) back = Math.min(back, q);
        jolt = Math.max(jolt, len(sub(s.ahead, last)));
        last = s.ahead;
        tilt = Math.max(tilt, Math.abs(dot(cross(s.ahead, s.top), unit(s.eye))));
        if (Math.abs(unit(s.eye)[2]) > 0.9995) poles++;
      }
    );
    expect(poles).toBeGreaterThan(10); expect(far).toBeGreaterThan(230); expect(back).toBeLessThan(3); expect(jolt).toBeLessThan(0.002); expect(tilt).toBeLessThan(1e-6);
  });
  it('weighs as the world says: paces and jumps on five worlds, and one that a jump leaves', () => {
    const flatland = (R = 6.371e6) => place(() => 0, 0, 0, { R }),
      high = (g: number) => {
        const w = world({ relief: flatland() }, g), v = stand(w, mid);
        go(w, v, 0.5);
        let top = 0;
        go(w, v, 0.02, { jump: true });
        go(w, v, 6, {}, s => { top = Math.max(top, alt(w, s) - STAND); });
        return top;
      };
    const h = [1.62, 3.71, 9.81, 18].map(high);
    console.log(
      'jumps, m: Moon, Mars, Earth, 18 m s-2',
      h.map(x => x.toFixed(2)).join(' '),
      'paces',
      [1.62, 3.71, 9.81, 18].map(g => `${gait(g).walk.toFixed(2)}/${gait(g).run.toFixed(2)}`).join(' ')
    );
    expect(h[2]).toBeCloseTo(0.4, 1); for (let k = 1; k < 4; k++) expect(h[k]!).toBeLessThan(h[k - 1]!);
    const w = world({ relief: flatland(900) }, 0.0004),
      v = stand(w, mid);
    go(w, v, 1, {});
    v.on = true;
    go(w, v, 0.01, { jump: true });
    go(w, v, 300);
    const a = alt(w, v);
    go(w, v, 300);
    expect(alt(w, v)).toBeGreaterThan(a + 900);
  });
  it('keeps its footing when the modeled leg force cannot lift its own weight', () => {
    // source: work–energy theorem, with the visitor's push of 2 Earth g over 0.4 m.
    expect(gait(19.5).jump ** 2 / 2).toBeCloseTo(0.048, 12);
    expect(gait(19.62).jump).toBe(0);
    expect(gait(22).jump).toBe(0);
    const w = world({ relief: place(() => 0, 0, 0) }, 22);
    const v = stand(w, mid);
    go(w, v, 0.5);
    const before = alt(w, v);
    go(w, v, 0.02, { jump: true });
    expect(v.on).toBe(true);
    expect(alt(w, v)).toBeCloseTo(before, 8);
  });
  it('lands from any height and goes on', () => {
    const w = world({ relief: place(() => 0, 0, 0) }, 9.81, { air: 1.2 }), v = stand(w, mid, undefined, 2000);
    let fast = 0;
    go(w, v, 70, {}, s => { fast = Math.max(fast, len(s.v)); });
    expect(fast).toBeGreaterThan(35);
    expect(fast).toBeLessThan(60);
    expect(v.on).toBe(true);
    expect(over(w, v)).toBeCloseTo(STAND, 2);
    const x = v.eye;
    go(w, v, 2, { ahead: 1 });
    expect(len(sub(v.eye, x))).toBeGreaterThan(1.5);
  });
  it('wades, swims, dives, finds the bottom solid and walks out', () => {
    const relief = place(x => Math.max(-0.15 * x, -9), 60, -9, { water: () => 0 }),
      w = world({ relief }),
      v = stand(w, at(relief, -6, 0)),
      seen = { wade: 0, swim: 0, under: 0 };
    let jump = 0, last = alt(w, v);
    const watch = (s: Visitor) => {
      jump = Math.max(jump, Math.abs(alt(w, s) - last));
      last = alt(w, s);
      if (s.on && w.space.ground.height(unit(s.eye)) < -0.3) seen.wade++;
      if (s.swims) seen.swim++;
      if (s.under) seen.under++;
    };
    go(w, v, 30, { ahead: 1 }, watch); expect(v.swims).toBe(true); expect(alt(w, v)).toBeCloseTo(0.1, 1);
    go(w, v, 14, { crouch: true }, watch); expect(v.under).toBe(true); expect(over(w, v)).toBeGreaterThan(0.2); expect(over(w, v)).toBeLessThan(0.7);
    v.ahead = mul(v.ahead, -1); v.top = unit(v.eye); go(w, v, 9, { jump: true }, watch); go(w, v, 60, { ahead: 1 }, watch);
    expect(v.swims).toBe(false); expect(alt(w, v)).toBeGreaterThan(1.6); expect(jump).toBeLessThan(0.05); expect(Math.min(...Object.values(seen))).toBeGreaterThan(50);
  });
  it('rides what moves: an island that drifts and turns, and is pushed by one that comes', () => {
    const [E, N] = compass(mid),
      R = 6.371e6,
      c = (k: number) => {
        const a = k * 0.0004;
        return {
          at: add(mul(mid, R + 30 + Math.sin(k * 0.002)), mul(E, k * 0.03)),
          turn: [add(mul(E, Math.cos(a)), mul(N, Math.sin(a))), add(mul(N, Math.cos(a)), mul(E, -Math.sin(a))), mid] as [Vector3, Vector3, Vector3] };
      };
    const isle: Mover = { address: 'isle', r: 14, shapes: [{ form: 'box', what: 'isle', c: [0, 0, 0], turn: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], half: [9, 9, 2] }], pose: c },
      w = world({ relief: place(() => 0, 0, 0), movers: [isle] }),
      v = visitor(add(c(0).at, mul(mid, 2 + STAND + 0.05)), E);
    go(w, v, 1);
    const own = () => { const p = c(v.step), q = sub(v.eye, p.at); return [dot(p.turn[0], q), dot(p.turn[1], q), dot(p.turn[2], q)] as Vector3; },
      a = own();
    go(w, v, 20);
    expect(v.mover).toBe('isle');
    expect(len(sub(own(), a))).toBeLessThan(0.01);
    expect(dot(sub(v.eye, mul(mid, R)), E)).toBeGreaterThan(60);
    go(w, v, 9, { ahead: 1 }); expect(v.mover).toBeUndefined(); expect(alt(w, v)).toBeLessThan(28);
    const ram: Mover = {
      address: 'ram',
      r: 4,
      shapes: [{ form: 'box', what: 'ram', c: [0, 0, 0], turn: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], half: [0.2, 3, 2] }],
      pose: k => ({ at: add(mul(mid, R + 2), mul(E, -60 + 1.2 * k)), turn: [E, N, mid] }) };
    const w2 = world({ relief: place(() => 0, 0, 0), movers: [ram] }), v2 = stand(w2, mid);
    go(w2, v2, 1);
    expect(dot(sub(v2.eye, ram.pose(v2.step).at), E)).toBeGreaterThan(0.4);
  });
  it('rises with the ground when an edit lifts it, and says when it had to move', () => {
    const low = place(() => 0, 0, 0), w = world({ relief: low }), v = stand(w, mid); go(w, v, 1);
    const up: World = { ...w, space: new Space({ relief: place(() => 0.2, 0.2, 0) }) }; go(up, v, 0.5); expect(over(up, v)).toBeCloseTo(STAND, 2);
    const hill: World = { ...w, space: new Space({ relief: place(() => 25, 25, 0) }) };
    let told = '';
    go(hill, v, 0.5, {}, s => { told = s.tell ?? told; });
    expect(told).toMatch(/lifted 2\d\.\d m/);
    expect(over(hill, v)).toBeCloseTo(STAND, 2);
    const w3 = world({ relief: low, groups: [group('rock', [{ form: 'egg', what: 'rock', c: mul(mid, 6.371e6), turn: upright(mid), half: [6, 6, 5] }])] }),
      u = stand(w3, mid);
    let said = '';
    go(w3, u, 0.1, {}, s => { said = s.tell ?? said; });
    expect(said).toContain('free spot');
    const b = bodyOf(u);
    expect(w3.space.fits(b.p, b.body)).toBe(true);
  });
});

describe('caves', () => {
  const relief = place(x => 14 * Math.exp(-(((x - 30) / 9) ** 2)), 14, 0),
    R = relief.radiusM,
    p = (x: number, y: number, h: number): Vector3 => { const [E, N] = compass(mid); return add(mul(mid, R + h), add(mul(E, x), mul(N, y))); };
  const c: Contents = {
    relief,
    caves: [{
      c: p(30, 0, 1),
      r: 34,
      hollows: [{ form: 'cone', what: 'cave', a: p(0, 0, 1.4), b: p(60, 0, 1.4), ra: 1.6, rb: 1.6 }, { form: 'cone', what: 'cave', a: p(0, 9, 1), b: p(60, 9, 1), ra: 0.2, rb: 0.2 }] }] };
  it('let one walk and fly through a hill where one fits, and not where one does not', () => {
    const w = world(c),
      v = stand(w, at(relief, 2, 0));
    let deep = 0;
    go(w, v, 45, { ahead: 1 }, s => { deep = Math.min(deep, over(w, s)); });
    expect(deep).toBeLessThan(-10);
    expect(dot(sub(v.eye, p(0, 0, 0)), compass(mid)[0])).toBeGreaterThan(55);
    const f = visitor(p(2, 0, 1.4), compass(mid)[0], 'fly'); go(w, f, 25, { ahead: 1 }); expect(dot(sub(f.eye, p(0, 0, 0)), compass(mid)[0])).toBeGreaterThan(55);
    const hit = w.space.sweep(p(2, 9, 1), mul(compass(mid)[0], 58), { r: 0.25, tall: 0, up: mid });
    expect(hit).toBeDefined();
    expect(w.space.sweep(p(2, 9, 1), mul(compass(mid)[0], 58), { r: 0.1, tall: 0, up: mid })).toBeUndefined();
  });
});

describe('flying', () => {
  it('dives at a planet and ends in a skim: never under the ground, never a dead stop', () => {
    const w = world(planet(), 3.71), [, N] = compass(mid), v = visitor(mul(mid, 3.3895e6 + 3e6), unit(add(mul(mid, -1), mul(N, 0.25))), 'fly'); let low = Infinity;
    go(w, v, 14, { ahead: 1, haste: 3 }, s => { const h = over(w, s); low = Math.min(low, h); }); expect(low).toBeGreaterThan(0.2); expect(over(w, v)).toBeLessThan(200);
    let slow = Infinity;
    go(w, v, 6, { ahead: 1, haste: 3 }, s => { slow = Math.min(slow, len(s.v)); low = Math.min(low, over(w, s)); });
    expect(slow).toBeGreaterThan(1.5);
    expect(low).toBeGreaterThan(0.2);
  });
  it('slides along a cliff', () => {
    const relief = place(x => 40 * Math.min(Math.max((x - 30) / 2, 0), 1), 40, 0),
      w = world({ relief }),
      [E, N] = compass(mid),
      v = visitor(mul(at(relief, 0, 0), relief.radiusM + 12), unit(add(E, N)), 'fly');
    go(w, v, 9, { ahead: 1, haste: 2 });
    expect(len(v.v)).toBeGreaterThan(3);
    expect(dot(sub(v.eye, mul(mid, len(v.eye))), N)).toBeGreaterThan(45);
    expect(dot(sub(v.eye, mul(mid, len(v.eye))), E)).toBeLessThan(31);
  });
  it('takes off and lands without the eye leaping', () => {
    const w = world({ relief: rough() }, 9.81, { air: 1.2 }), v = stand(w, mid); go(w, v, 1); let last = viewOf(v).eye, most = 0, was = v.v, jerk = 0;
    const see = (s: Visitor) => { const e = viewOf(s).eye;
    most = Math.max(most, len(sub(e, last)) - 2 * len(s.v) / 120);
    jerk = Math.max(jerk, len(sub(s.v, was)));
    last = e;
    was = s.v; };
    go(w, v, 0.01, { fly: true }, see);
    go(w, v, 2, { rise: 1, ahead: 0.3 }, see);
    go(w, v, 1, { ahead: 1 }, see);
    expect(v.mode).toBe('fly');
    go(w, v, 0.01, { land: true }, see);
    go(w, v, 6, {}, see);
    expect(v.on).toBe(true); expect(over(w, v)).toBeCloseTo(STAND, 1); expect(most).toBeLessThan(0.03);
  });
  it('keeps the first plane of the picture out of trunks and ground', () => {
    const w = world(forest()), v = stand(w, mid), T = Math.tan(0.6), A = 1.6; let least = Infinity;
    go(
      w,
      v,
      15,
      { ahead: 1, run: true },
      s => {
        if (s.step % 20) return;
        const q = viewOf(s), n = nearLimit(w, q.eye, T, A), side = cross(q.ahead, q.top);
        least = Math.min(least, n);
        for (const x of [-1, 1]) for (const y of [-1, 1]) {
          const c = add(q.eye, mul(add(q.ahead, add(mul(side, x * T * A), mul(q.top, y * T))), n));
          expect(w.space.nearest(c, { r: 0, tall: 0, up: unit(c) }, 0)).toBeUndefined();
        }
      }
    );
    expect(least).toBeGreaterThan(0.02);
  });
  it('passes through solids only when asked, and comes free again', () => {
    const w = world(planet(), 3.71),
      v = stand(w, mid);
    v.mode = 'fly';
    v.high = 0.25;
    v.ahead = mul(mid, -1);
    v.top = compass(mid)[1];
    for (let k = 0; k < 600; k++) step(w, v, { ...STILL, ahead: 1 }, { through: true, sway: 0, kind: true });
    expect(over(w, v)).toBeLessThan(-3);
    step(w, v, STILL);
    expect(v.tell).toMatch(/lifted/);
    expect(over(w, v)).toBeGreaterThan(0.2);
  });
});

it('hands become wishes', () => {
  expect(fromKeys(new Set(['KeyW', 'ShiftLeft', 'KeyD']))).toMatchObject({ ahead: 1, aside: 1, run: true, jump: false });
  expect(gait(9.81).walk).toBeCloseTo(1.4); expect(CROUCH).toBeLessThan(STAND);
  const a = { eye: [1, 0, 0] as Vector3, ahead: [0, 1, 0] as Vector3, top: [1, 0, 0] as Vector3 }; expect(between(a, a, 0.3).eye).toEqual([1, 0, 0]);
  void village; void values; void flat;
});
