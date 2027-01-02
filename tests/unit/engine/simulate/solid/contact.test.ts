import { describe, expect, it } from 'vitest';
import { CELLS, direction, faceOf, nodeAt } from '../../../../../src/core/math/geometry/cube';
import { PC_PER_KM, positionAt, childFrame, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { grid } from '../../../../../src/engine/render/debug-picture/surface/sphere';
import { solidFrom } from '../../../../../src/engine/simulate/matter/surface/solid';
import { Contact, type Cast, type ContactWorld } from '../../../../../src/engine/simulate/solid/contact';
import { Ground, type Relief } from '../../../../../src/engine/simulate/solid/ground/triangles';
import { gap, type Cone } from '../../../../../src/engine/simulate/solid/geometry/shapes';
import { NO_WIDTH, Space, group, type Body, type Contents, type Mover } from '../../../../../src/engine/simulate/solid/space';
import { add, along, cross, dot, len, mul, sub, unit, type Turn, type Vector3 } from '../../../../../src/engine/simulate/solid/geometry/vec';
import { SECOND, type Moment } from '../../../../../src/universe/time/clock';
import { chances } from '../../../../../tools/measure/solid/paths';
import { MadeRelief, compass, forest, roll } from '../../../../../tools/measure/solid/worlds';

const METRE_PC = PC_PER_KM / 1000, LEVEL: Turn = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const system = childFrame(universeFrame(), { id: 'system', kind: 'system', unitPc: METRE_PC, radius: 1e14 });
const worldAt = (address: string, contents: Contents, place: (moment: Moment) => Vector3 = () => [0, 0, 0]): ContactWorld =>
  ({ address, space: new Space(contents), groundAt: moment => childFrame(system, { id: address, kind: 'body', unitPc: METRE_PC, offset: place(moment), radius: 1e9 }) });
const from = (world: ContactWorld, p: Vector3) => positionAt(world.groundAt(0n), p);
const hit = (cast: Cast) => { if (cast.state !== 'hit') throw Error(`ended ${cast.state} after ${cast.distanceM} m`); return cast; };

const mid = unit([0.4, 0.55, 0.5]), [E, N] = compass(mid), R = 6.371e6;
const flat = (heightAt: (x: number, y: number) => number, more: Partial<Relief> = {}): Relief => ({ radiusM: R, most: 40, least: -40, block: 1, top: () => 40, matter: () => ({ what: 'basalt', hold: 0.9, slide: 0.6 }), ...more,
  heights: (face, level, x0, y0, n) => Float64Array.from({ length: (n + 1) ** 2 }, (_, k) => { const d = direction(face, nodeAt(level, x0 + k % (n + 1)), nodeAt(level, y0 + Math.floor(k / (n + 1)))); return heightAt(dot(d, E) * R, dot(d, N) * R); }) });
const spot = (x: number, y: number, h: number): Vector3 => { const d = unit(add(mul(mid, R), add(mul(E, x), mul(N, y)))); return mul(d, R + h); };
const tube = (a: Vector3, b: Vector3, r: number): Cone => ({ form: 'cone', what: 'cave', a, b, ra: r, rb: r });
const BODIES: [string, Body][] = [['a line of no width', NO_WIDTH], ['a ball', { r: 0.25, tall: 0, up: mid }], ['somebody upright', { r: 0.28, tall: 1.2, up: mid }]];

it('stands on the triangles that are drawn', () => {
  const radiusM = 6400, height = (d: Vector3) => 120 * d[0] * d[1] + 85 * d[1] * d[2] ** 2 - 70 * d[0] * d[2];
  const ground = new Ground({ radiusM, most: 400, least: -400, cellM: 1e6, block: 1, top: () => 400, heights: (face, level, x, y) => Float64Array.of(height(direction(face, nodeAt(level, x), nodeAt(level, y)))) });
  const r = chances(101);
  expect(ground.level).toBe(0);
  for (let q = 0; q < 60; q++) {
    const d = unit([r() - 0.5, r() - 0.5, r() - 0.5]), { face } = faceOf(d), points: Vector3[] = [];
    for (let y = 0; y <= CELLS; y++) for (let x = 0; x <= CELLS; x++) { const n = direction(face, nodeAt(0, x), nodeAt(0, y)); points.push(mul(n, radiusM + height(n))); }
    const under: number[] = [];
    const scene = { triangle: (_: number, a: Vector3, b: Vector3, c: Vector3) => {
      const n = cross(sub(b, a), sub(c, a)), p = mul(d, dot(n, a) / dot(n, d)), inside = [[a, b], [b, c], [c, a]].map(([s, e]) => dot(cross(sub(e!, s!), sub(p, s!)), n));
      if (dot(p, d) > 0 && inside.every(x => x >= -1e-6 * dot(n, n))) under.push(len(p) - radiusM);
    } };
    grid(scene as never, 0, points, CELLS, 0);
    expect(under.length).toBeGreaterThan(0);
    expect(ground.height(d)).toBeCloseTo(under[0]!, 6);
  }
});

describe('one answer for feet, a line and a ball', () => {
  for (const [name, body] of BODIES) {
    it(`${name} meets a slope, by its material`, () => {
      const world = worldAt('hill', { relief: flat(x => 0.5 * x) }), met = hit(new Contact([world]).cast({ moment: 0n, from: from(world, spot(0, 0, 3)), wayM: mul(E, 30), body }));
      const low = body.r ? (3 - body.r / Math.cos(Math.atan(0.5))) / 0.5 : 6;
      expect(met.distanceM).toBeGreaterThan(low - 0.03); expect(met.distanceM).toBeLessThan(low + 0.01);
      expect(met).toMatchObject({ what: 'ground', stuff: 'basalt', uncertainM: 0, world: 'hill' });
      expect(dot(met.normal, unit(add(mul(E, -0.5), mid)))).toBeGreaterThan(0.9999);
      expect(solidFrom(met.stuff).ok).toBe(true);
    });
    it(`${name} meets a tree, by its material`, () => {
      const trunk: Cone = { ...tube(spot(10, 0, -1), spot(10, 0, 9), 0.4), what: 'tree', stuff: 'oak bark' };
      const world = worldAt('wood', { relief: flat(() => 0), groups: [group('trees', [trunk])] }), met = hit(new Contact([world]).cast({ moment: 0n, from: from(world, spot(0, 0, 1)), wayM: mul(E, 30), body }));
      expect(met.distanceM).toBeCloseTo(9.6 - body.r, 2);
      expect(met).toMatchObject({ what: 'tree', stuff: 'oak bark' });
      expect(solidFrom(met.stuff).ok).toBe(true);
    });
    it(`${name} goes through two caves that meet and stops at the far wall, by the rock there`, () => {
      const wide = 1.5, caves = [{ c: spot(10, 0, -10), r: 13, hollows: [tube(spot(0, 0, -10), spot(20, 0, -10), wide)] }, { c: spot(30, 0, -10), r: 13, hollows: [tube(spot(18, 0, -10), spot(40, 0, -10), wide)] }];
      const matter = (_: Vector3, h: number) => ({ what: h < -5 ? 'limestone' : 'soil', hold: 0.9, slide: 0.6 });
      for (const order of [caves, [...caves].reverse()]) {
        const world = worldAt('karst', { relief: flat(() => 0, { matter }), caves: order }), contact = new Contact([world]);
        const met = hit(contact.cast({ moment: 0n, from: from(world, spot(0, 0, -10.6)), wayM: mul(E, 90), body }));
        expect(met.distanceM).toBeGreaterThan(38.5); expect(met.distanceM).toBeLessThan(41.6);
        expect(met).toMatchObject({ what: 'ground', stuff: 'limestone' });
      }
    });
    it(`${name} is told of water on its way, and still finds the bed`, () => {
      const world = worldAt('sea', { relief: flat(() => -8, { water: () => 0 }) }), cast = new Contact([world]).cast({ moment: 0n, from: from(world, spot(0, 0, 20)), wayM: mul(mid, -50), body });
      expect(cast.water).toMatchObject({ fromBelow: false });
      expect(cast.water!.distanceM).toBeCloseTo(20 - body.r, 3);
      expect(hit(cast).distanceM).toBeCloseTo(28 - body.r, 2);
    });
  }
  it('a body that lies down is stopped at its far end', () => {
    const world = worldAt('bank', { relief: flat((x, y) => x > 10 && y > 6 ? 5 : 0) }), lying: Body = { r: 0.28, tall: 8, up: N };
    const met = hit(new Contact([world]).cast({ moment: 0n, from: from(world, spot(0, 0, 1)), wayM: mul(E, 30), body: lying }));
    expect(met.distanceM).toBeGreaterThan(8); expect(met.distanceM).toBeLessThan(11);
  });
  it('a line of no width never passes a solid, nor stops short of one, in a wood', () => {
    const space = new Space(forest()), r = chances(5), body = NO_WIDTH;
    let met = 0;
    for (let n = 0; n < 400; n++) {
      const d = unit(add(mul(mid, R), add(mul(E, 60 * r()), mul(N, 60 * r())))), p = mul(d, R + space.ground.height(d) + 1 + 12 * r()), u = unit([r() - 0.5, r() - 0.5, r() - 0.5]);
      if (!space.fits(p, body)) continue;
      const touch = space.sweep(p, mul(u, 40), body), freeM = touch ? 40 * touch.t : 40;
      for (let s = 0; s < freeM - 0.01; s += 0.05) { const q = along(p, u, s), near = space.nearest(q, body, 0); expect(near === undefined || near.gap > -1e-6).toBe(true); }
      if (touch) { met++; expect(space.nearest(touch.at, body, 0.02)).toBeDefined(); }
    }
    expect(met).toBeGreaterThan(200);
  });
});

describe('water', () => {
  const lake = worldAt('lake', { relief: flat(x => Math.abs(x) < 50 ? -5 : 5, { water: () => 2 }) }), contact = new Contact([lake]), cast = (p: Vector3, wayM: Vector3) => contact.cast({ moment: 0n, from: from(lake, p), wayM });
  it('is left from below and entered from above at the same face', () => {
    const down = cast(spot(0, 0, 9), mul(mid, -9)).water!, up = cast(spot(0, 0, 0), mul(mid, 9)).water!;
    expect(down).toMatchObject({ fromBelow: false }); expect(up).toMatchObject({ fromBelow: true });
    expect(down.distanceM).toBeCloseTo(7, 6); expect(up.distanceM).toBeCloseTo(2, 6);
    expect(dot(down.normal, up.normal)).toBeCloseTo(-1, 9);
  });
  it('is not there where the land is higher than it', () => {
    const dry = cast(spot(100, 0, 9), mul(mid, -9));
    expect(dry.state).toBe('hit'); expect(dry.water).toBeUndefined();
    const wet = contact.surface('lake', 0n, from(lake, spot(0, 0, 9))), land = contact.surface('lake', 0n, from(lake, spot(100, 0, 9)));
    expect(wet).toMatchObject({ ok: true, value: { waterM: 2 } }); expect(wet.ok && wet.value.waterDepthM).toBeCloseTo(7, 6); expect(land).toMatchObject({ ok: true, value: { waterDepthM: 0 } });
  });
  it('is touched by a way that dips into the sea of a ball and comes out', () => {
    const relief: Relief = flat(() => -20, { water: () => 0, top: () => -20 }), sea = worldAt('sea', { relief }), ask = { moment: 0n, from: from(sea, add(mul(mid, R - 1), mul(E, -9000))), wayM: mul(E, 18000) }, dip = new Contact([sea]).cast({ ...ask, workSpans: 4 });
    expect(new Contact([sea]).cast(ask).state).toBe('cut short');
    expect(dip.state).toBe('free');
    // source: Pythagoras, half the chord 1 m under the top of the ball
    expect(dip.water!.distanceM).toBeCloseTo(9000 - Math.sqrt(R ** 2 - (R - 1) ** 2), 1);
  });
  it('is not met behind the wall that stops the way', () => {
    const wall = group('wall', [{ form: 'box', what: 'wall', stuff: 'granite', c: spot(0, 0, 6), turn: [E, N, mid], half: [9, 9, 0.5] }]), w = worldAt('pool', { relief: flat(() => -5, { water: () => 2 }), groups: [wall] });
    const met = new Contact([w]).cast({ moment: 0n, from: from(w, spot(0, 0, 9)), wayM: mul(mid, -20) });
    expect(met).toMatchObject({ state: 'hit', stuff: 'granite' }); expect(met.water).toBeUndefined();
  });
});

describe('how sure it is', () => {
  const fine = new MadeRelief({ seed: 7, radiusM: R, waves: roll(7, 900, 12, 4) });
  const readAt = (level: number): Relief => {
    const heightAt = (d: Vector3) => {
      const { face, u, v } = faceOf(d), n = CELLS / 2 * 2 ** level, x = (u + 1) * n, y = (v + 1) * n, i = Math.floor(x), j = Math.floor(y), s = x - i, t = y - j, g = (a: number, b: number) => fine.at(direction(face, (i + a) / n - 1, (j + b) / n - 1));
      return (g(0, 0) * (1 - s) + g(1, 0) * s) * (1 - t) + (g(0, 1) * (1 - s) + g(1, 1) * s) * t;
    };
    // source: no slope of values() is steeper than STEEP a / l, summed over the waves (tools/measure/solid/worlds.ts), over the cell's diagonal and its stretch by the cube
    const cellM = Math.PI / 2 * R / (CELLS * 2 ** level), uncertainM = 2 * cellM * fine.w.waves.reduce((sum, { a, l }) => sum + 6.5 * a / l, 0);
    return { ...flat(() => 0), most: fine.most, least: fine.least, top: () => fine.most, uncertainM: () => uncertainM, matter: undefined,
      heights: (face, at_, x0, y0, n) => Float64Array.from({ length: (n + 1) ** 2 }, (_, k) => heightAt(direction(face, nodeAt(at_, x0 + k % (n + 1)), nodeAt(at_, y0 + Math.floor(k / (n + 1)))))) };
  };
  it('says of a coarser page by how much it may be off, and is off by no more', () => {
    const truth = worldAt('ground', { relief: fine }), r = chances(3);
    let last = Infinity;
    for (const level of [12, 14, 16]) {
      const read = worldAt('ground', { relief: readAt(level) }); let worst = 0, told = 0;
      for (let n = 0; n < 40; n++) {
        const ask = { moment: 0n, from: from(truth, mul(unit(add(mul(mid, R), add(mul(E, 3000 * r()), mul(N, 3000 * r())))), R + 200)), wayM: mul(mid, -400) };
        const a = hit(new Contact([truth]).cast(ask)), b = hit(new Contact([read]).cast(ask));
        worst = Math.max(worst, Math.abs(a.distanceM - b.distanceM)); told = b.uncertainM;
      }
      expect(worst).toBeLessThanOrEqual(told); expect(told).toBeLessThan(last); last = told;
    }
  });
  it('stops where the ground is not made, says so, and does not take the ball for ground', () => {
    const unmade = worldAt('new', { relief: flat(() => 0, { uncertainM: d => dot(d, E) * R < 0 ? 0 : null }) }), contact = new Contact([unmade]);
    const cast = contact.cast({ moment: 0n, from: from(unmade, spot(20, 0, 500)), wayM: mul(mid, -900) });
    expect(cast.state).toBe('unmade'); expect(cast.distanceM).toBeGreaterThan(450); expect(cast.distanceM).toBeLessThan(460.01);
    expect(contact.surface('new', 0n, from(unmade, spot(20, 0, 5)))).toEqual({ ok: false, error: { kind: 'ground not made', address: 'new', lowestM: -40, highestM: 40 } });
    expect(hit(contact.cast({ moment: 0n, from: from(unmade, spot(-20, 0, 500)), wayM: mul(mid, -900) })).distanceM).toBeCloseTo(500, 2);
    expect(contact.surface('elsewhere', 0n, from(unmade, mid))).toMatchObject({ ok: false, error: { kind: 'no such world' } });
  });
});

describe('many worlds and moments', () => {
  const ball = (radiusM: number): Contents => ({ relief: { radiusM, most: 0, least: 0, block: 1, top: () => 0, heights: (_f, _l, _x, _y, n) => new Float64Array((n + 1) ** 2) } });
  const one = worldAt('one', ball(2000)), two = worldAt('two', ball(1500), m => m === 0n ? [12000, 0, 0] : [0, 12000, 0]);
  it('finds the nearest world on a way at the moment asked, in any order', () => {
    const ask = (worlds: ContactWorld[], moment: Moment) => new Contact(worlds).cast({ moment, from: positionAt(system, [-9000, 0, 0]), wayM: [40000, 0, 0] });
    const beyond = (worlds: ContactWorld[], moment: Moment) => new Contact(worlds).cast({ moment, from: positionAt(system, [2500, 0, 0]), wayM: [40000, 0, 0] });
    for (const worlds of [[one, two], [two, one]]) {
      const first = beyond(worlds, 0n);
      expect(hit(first)).toMatchObject({ world: 'two' }); expect(first.distanceM).toBeCloseTo(8000, 1);
      expect(beyond(worlds, SECOND).state).toBe('free');
      expect(beyond(worlds, 0n)).toEqual(first);
      expect(hit(ask(worlds, 0n))).toMatchObject({ world: 'one' });
    }
  });
  it('meets what moves where it is at that moment, whatever was asked before', () => {
    const train: Mover = { address: 'train', r: 4, shapes: [{ form: 'box', what: 'train', stuff: 'worn steel', c: [0, 0, 0], turn: LEVEL, half: [1, 1, 1] }], pose: step => ({ at: spot(step / 12, 0, 1), turn: LEVEL }) };
    const world = worldAt('rails', { relief: flat(() => 0), movers: [train] }), contact = new Contact([world]), ask = (moment: Moment) => contact.cast({ moment, from: from(world, spot(20, 0, 9)), wayM: mul(mid, -20) });
    const there = ask(2n * SECOND);
    expect(hit(there)).toMatchObject({ mover: 'train', stuff: 'worn steel' });
    expect(hit(ask(0n))).toMatchObject({ what: 'ground' });
    expect(ask(2n * SECOND)).toEqual(there);
  });
});

it('a shape\'s own distance agrees with where a line stops', () => {
  const r = chances(12), cone: Cone = { ...tube([0, 0, R + 5], [2, 1, R + 9], 0.8), rb: 0.2 }, space = new Space({ relief: flat(() => -30), groups: [group('one', [cone])] });
  let met = 0;
  for (let n = 0; n < 400; n++) {
    const p: Vector3 = [12 * r() - 6, 12 * r() - 6, R + 20], u = unit(sub([4 * r() - 1, 4 * r() - 2, R + 4 + 6 * r()], p)), touch = space.sweep(p, mul(u, 20), NO_WIDTH);
    if (touch?.what === 'cave') { met++; expect(gap(cone, touch.at)).toBeGreaterThan(-1e-6); expect(gap(cone, touch.at)).toBeLessThan(0.01); }
    else for (let s = 0; s < 20; s += 0.05) expect(gap(cone, along(p, u, s))).toBeGreaterThan(0);
  }
  expect(met).toBeGreaterThan(60);
});
