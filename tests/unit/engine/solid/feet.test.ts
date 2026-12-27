/** On foot among things as they are drawn (src/engine/solid): bodies in boxes, walls, steps, and the kinds that say what of them is solid. */
import { describe, expect, it } from 'vitest';
import { ItemIndex } from '../../../../src/engine/things/items';
import { Jobs, type JobSource } from '../../../../src/engine/jobs';
import type { AnyKind, Cell } from '../../../../src/engine/kind';
import { boxed, facesOf, sorted, turnedRows, type Bodies, type Faces } from '../../../../src/engine/solid/bodies';
import { Feet } from '../../../../src/engine/solid/feet';
import { Near, solidsOf } from '../../../../src/engine/solid/near';
import type { Put } from '../../../../src/engine/solid/space';
import { add, along, cross, dot, len, mul, sub, unit, type Turn, type V3 } from '../../../../src/engine/solid/vec';
import { standing } from '../../../../src/engine/level/stand';
import { WORLD_KINDS } from '../../../../src/kinds/world';
import { cottage, laidBuilding } from '../../../../src/kinds/laid-building/world';
import { LIBRARY, way } from '../../../../src/kinds/loose-stones/shape';
import { chances } from '../../../../tools/solid/paths';

const R = 1.7e6, UP = unit([0.3, -0.5, 0.8]), E = unit(cross([0, 0, 1], UP)), N = cross(UP, E), NONE = { forward: 0, right: 0, up: 0, fast: false };
/** The faces of a box, by its middle and half its sides. */
const box = (h: V3): Faces => {
  const p: number[] = [], f: number[] = [];
  for (let k = 0; k < 8; k++) p.push(k & 1 ? h[0] : -h[0], k & 2 ? h[1] : -h[1], k & 4 ? h[2] : -h[2]);
  for (const [a, b, c, d] of [[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5]]) f.push(a!, b!, c!, a!, c!, d!);
  return { p: Float32Array.from(p), f: Uint32Array.from(f) };
};
/** On flat land about UP: so far east, north and over it. */
const at = (x: number, y: number, z: number): V3 => add(add(mul(UP, R + z), mul(E, x)), mul(N, y));
const put = (q: Faces, x: number, y: number, z: number, name = 'box'): Put => { const b = sorted(q); return { name, what: name, at: at(x, y, z), r: 60, rows: [E, N, UP], bodies: b, part: 0 }; };
const feet = () => new Feet('flat', { radiusM: R, gravity: 9.81, height: () => 0, version: () => 0 }, 1.7);
/** Walks for so many seconds; how far east, north and over the ground the eye is. */
const walk = (f: Feet, from: V3, puts: readonly Put[], seconds: number, ahead: V3, o: Partial<typeof NONE> = {}, right = cross(ahead, UP)): V3 => {
  let eye = from; for (let k = 0; k < seconds * 120; k++) eye = f.go(eye, ahead, right, { ...NONE, ...o }, puts) ?? eye;
  const d = sub(eye, mul(UP, R)); return [dot(d, E), dot(d, N), len(eye) - R];
};

it('finds every triangle that a ball touches in its boxes', () => {
  const r = chances(3), p = Float32Array.from({ length: 900 }, () => 8 * r() - 4), q: Faces = { p, f: Uint32Array.from({ length: 1200 }, () => Math.floor(300 * r())) }, b = sorted(q);
  const rows: Turn = [[0.6, 0.1, 0], [0, -1.4, 0.2], [0.3, 0, 0.9]], on = (i: number): V3 => [0, 1, 2].map(c => rows[0][c]! * p[3 * i]! + rows[1][c]! * p[3 * i + 1]! + rows[2][c]! * p[3 * i + 2]!) as V3;
  let some = 0;
  for (let n = 0; n < 200; n++) {
    const c: V3 = [6 * r() - 3, 6 * r() - 3, 6 * r() - 3], reach = 0.1 + r(), got = new Set<number>(); boxed(b, 0, rows, c, reach, (_, o) => { expect(got.has(o)).toBe(false); got.add(o); });
    // Corners alone: enough to say that a triangle has to be there.
    for (let t = 0; t < q.f.length; t += 3) if ([0, 1, 2].some(k => len(sub(on(q.f[t + k]!), c)) < reach)) { some++; expect(got.has(t)).toBe(true); }
  }
  expect(some).toBeGreaterThan(100);
});

describe('on foot', () => {
  it('stands as high as it did, walks a man\'s pace and rests', () => {
    const f = feet(), to = walk(f, at(0, 0, 1.7), [], 10, E, { forward: 1 });
    expect(to[0]).toBeGreaterThan(12); expect(to[0]).toBeLessThan(14.5); expect(Math.abs(to[1])).toBeLessThan(0.05); expect(to[2]).toBeCloseTo(1.7, 1);
    const eye = at(to[0], to[1], to[2]); walk(f, eye, [], 3, E); expect(f.stands).toBe('ground'); expect(f.speed).toBe(0);
    expect(f.go(at(...walk(f, eye, [], 3, E)), E, cross(E, UP), NONE, [])).toBeNull();
  });
  it('goes to the hand that is asked for in frames of either hand', () => {
    expect(walk(feet(), at(0, 0, 1.7), [], 2, E, { right: 1 }, mul(N, -1))[1]).toBeLessThan(-2); expect(walk(feet(), at(0, 0, 1.7), [], 2, E, { right: 1 }, N)[1]).toBeGreaterThan(2);
  });
  it('is stopped by a wall, slides along it, and gets through a door', () => {
    const wall = [put(box([0.1, 5, 1.5]), 3, 5.5, 1.5, 'left'), put(box([0.1, 5, 1.5]), 3, -5.5, 1.5, 'right')];
    const stopped = walk(feet(), at(0, 3, 1.7), wall, 6, E, { forward: 1, fast: true }); expect(stopped[0]).toBeGreaterThan(2.55); expect(stopped[0]).toBeLessThan(2.63);
    const along_ = walk(feet(), at(0, 3, 1.7), wall, 3, unit(add(E, N)), { forward: 1 }); expect(along_[0]).toBeLessThan(2.63); expect(along_[1]).toBeGreaterThan(5);
    expect(walk(feet(), at(0, 0, 1.7), wall, 6, E, { forward: 1 })[0]).toBeGreaterThan(6);
  });
  it('steps on what is as high as a stair, and stands under a roof but not through it', () => {
    const f = feet(), on = walk(f, at(0, 0, 1.7), [put(box([1.5, 1.5, 0.15]), 3, 0, 0.15, 'slab')], 2.2, E, { forward: 1 }); expect(on[2]).toBeCloseTo(2, 1); expect(f.stands).toBe('slab');
    const roof = [put(box([4, 4, 0.05]), 0, 0, 2.05, 'roof')]; let top = 0, eye = at(0, 0, 1.7); const g = feet(); for (let k = 0; k < 240; k++) { eye = g.go(eye, E, cross(E, UP), { ...NONE, up: 1 }, roof) ?? eye; top = Math.max(top, len(eye) - R); }
    expect(top).toBeLessThan(2); expect(top).toBeGreaterThan(1.7);
  });
  it('is held by a round trunk', () => {
    const none = { p: new Float32Array(0), f: new Uint32Array(0), cones: Float32Array.of(0, 0, -0.5, 0, 0, 9, 0.4, 0.2) }, tree = [{ ...put(none, 3, 0.02, 0, 'tree'), rows: [mul(E, 1.5), mul(N, 1.5), mul(UP, 1.5)] as Turn }];
    let least = Infinity, eye = at(0, 0, 1.7); const f = feet(); for (let k = 0; k < 600; k++) { eye = f.go(eye, E, cross(E, UP), { ...NONE, forward: 1 }, tree) ?? eye; const d = sub(eye, at(3, 0.02, 0)); least = Math.min(least, len(along(d, UP, -dot(d, UP)))); }
    // The trunk is some 0.56 m thick to a side at the hip, the body 0.28; the head sways by a centimetre.
    expect(least).toBeGreaterThan(0.75);
  });
});

/** Does the work at once, on this thread. */
const jobsOf = (sources: readonly JobSource[]) => new Jobs({ size: 4, run: async (id, job, data) => sources.find(s => s.id === id)!.jobs![job]!.run(data), stop() { /* nothing runs */ } });
const cell: Cell = { frame: 'w/ground', level: 0, at: [0, 0, 0] };

describe('things as they are drawn', () => {
  it('a house stops one at its bricks, where the house stands', async () => {
    const index = new ItemIndex(), jobs = jobsOf(solidsOf(WORLD_KINDS)), near = new Near(index, () => jobs), house = cottage(4);
    index.put(cell, laidBuilding as AnyKind, [{ n: 0, place: { frame: 'w/ground', offset: at(0, 0, 0), turn: standing(UP) }, data: house }]);
    const eye = at(12, 0, 1.7); expect(near.about('w/ground', eye, 1, 0n)).toHaveLength(0); expect(near.waiting).toBe(1);
    await new Promise(r => setTimeout(r, 20));
    const puts = near.about('w/ground', eye, 1, 0n); expect(puts).toHaveLength(1); expect(puts[0]!.stuff).toBe(house.brick); expect(near.waiting).toBe(0); expect(near.about('w/ground', eye, 1, 0n)).toBe(puts);
    // From all sides, slowly inwards: never nearer to its middle than its shorter half and the body, but for the depth of a door and its window frames.
    const inner = house.deepM / 2 - 0.1 + 0.27;
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, w = add(mul(E, Math.cos(a)), mul(N, Math.sin(a))), from = add(at(0, 0, 1.7), mul(w, 9)), to = walk(feet(), from, puts, 9, mul(w, -1), { forward: 1 }); expect(Math.hypot(to[0], to[1])).toBeGreaterThan(inner); expect(Math.hypot(to[0], to[1])).toBeLessThan(5.6); }
  });
  it('a stone is the one of the picture, turned and as large', () => {
    const k = WORLD_KINDS.find(x => x.id === 'loose-stones')!, b = sorted(k.solid!.faces({})), turn = [0.2, -0.4, 0.1, Math.sqrt(1 - 0.21)] as const, stone = { at: [3, 1, 0.4], turn, sizeM: 2, shape: 5, own: 0 };
    const { rows, part } = k.solid!.at!(stone, {})!; expect(part).toBe(5); expect(rows).toEqual(turnedRows(turn, 2, [3, 1, 0.4])); expect(k.solid!.at!({ ...stone, sizeM: 0.05 }, {})).toBeNull();
    for (let i = b.parts![5]!; i < b.parts![6]!; i += 37) { const o = 3 * b.f[i]!, p: V3 = [b.p[o]!, b.p[o + 1]!, b.p[o + 2]!]; expect(len(p)).toBeCloseTo(way(LIBRARY[5]!, unit(p)), 4); }
  });
  it('are given by every kind that one would run into', () => {
    const solid = new Set(WORLD_KINDS.filter(k => k.solid).map(k => k.id));
    for (const id of ['tree', 'beech-wood', 'loose-stones', 'ground-pieces', 'laid-building', 'laid-things', 'rock-wall', 'rock-roof', 'hanging-rock', 'floating-isle', 'made-thing', 'alien-things', 'ossar', 'works', 'place-things', 'rock-place', 'sea-isle']) expect(solid.has(id), id).toBe(true);
    for (const id of ['fern', 'herb', 'standing-mist', 'far-wood', 'small-life']) expect(solid.has(id), id).toBe(false);
    // Of the seas the rock and the floor, not what lives there.
    const sea = WORLD_KINDS.find(k => k.id === 'sea-life')!.solid!; expect(sea.of!({ of: { ask: { sea: 'cave' }, parts: [] } })).toBeNull(); expect(sea.of!({ of: { ask: { rock: 'cave' }, parts: [] } })).not.toBeNull();
  });
  it('read a job\'s words, all corners or some', () => {
    const f = new Float32Array([9, 0, 0, 0, 7, 1, 0, 0, 7, 0, 1, 0, 7, 0, 0, 1, 7]), made = { words: new Uint32Array(f.buffer), index: Uint32Array.of(0, 1, 2, 3, 1, 2) };
    expect([...facesOf(made, 4, 1).p]).toEqual([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]); expect([...facesOf(made, 4, 1, c => c > 0).f]).toEqual([3, 1, 2]);
    void ({} as Bodies);
  });
});

describe('where a flight ends', () => {
  const sea = (deep: number, waves: number) => new Feet('sea', { radiusM: R, gravity: 9.81, height: () => -deep, sea: true, waves: () => waves, version: () => 0 }, 1.7);
  it('over the sea it stays as on a small boat, until somebody steps in', () => {
    for (const waves of [0, 2]) { const f = sea(30, waves), eye = at(0, 0, 1.7); for (let k = 0; k < 240; k++) expect(f.go(eye, E, cross(E, UP), NONE, [])).toBeNull(); expect(f.stands).toBeUndefined(); expect(f.speed).toBe(0); expect(f.go(eye, E, cross(E, UP), { ...NONE, forward: 1 }, [])).not.toBeNull(); expect(f.stands).toBe('water'); }
  });
  it('over the sea it slips in gently and swims with the eyes just over the waves', () => {
    for (const waves of [0, 2]) {
      const f = sea(30, waves); let eye = at(0, 0, 1.7), last = 1.7, fast = 0; for (let k = 0; k < 480; k++) { eye = f.go(eye, E, cross(E, UP), k ? NONE : { ...NONE, forward: 1 }, []) ?? eye; const h = len(eye) - R; fast = Math.max(fast, Math.abs(h - last) * 120); last = h; }
      expect(f.stands).toBe('water'); expect(fast).toBeLessThan(1.6); expect(last).toBeCloseTo(waves / 2 + 0.1, 1);
    }
    // In water to the knee one stands.
    const f = sea(0.4, 0); expect(walk(f, at(0, 0, 1.7), [], 2, E)[2]).toBeCloseTo(1.3, 1); expect(f.stands).toBe('ground');
  });
  it('inside a rock or a wall it comes out to the nearest free place; in a room it stays', () => {
    const rock = [put(box([3, 4, 3]), 0, 0, 1, 'rock')], out = walk(feet(), at(1, 0, 1.7), rock, 0.05, E); expect(Math.max(Math.abs(out[0]) - 3, Math.abs(out[1]) - 4, out[2] - 4)).toBeGreaterThan(0); expect(Math.hypot(out[0] - 1, out[1], out[2] - 1.7)).toBeLessThan(6);
    const room = [put(box([0.2, 3, 2]), 3, 0, 1, 'a'), put(box([0.2, 3, 2]), -3, 0, 1, 'b'), put(box([3, 0.2, 2]), 0, 3, 1, 'c'), put(box([3, 0.2, 2]), 0, -3, 1, 'd'), put(box([3.2, 3.2, 0.2]), 0, 0, 3, 'roof')], stays = walk(feet(), at(0.5, 0.5, 1.7), room, 1, E);
    expect(stays[0]).toBeCloseTo(0.5, 1); expect(stays[1]).toBeCloseTo(0.5, 1);
    // The rock came after the visitor.
    const f = feet(), eye = at(...walk(f, at(1, 0, 1.7), [], 1, E)), then = walk(f, eye, rock, 0.05, E); expect(Math.max(Math.abs(then[0]) - 3, Math.abs(then[1]) - 4, then[2] - 4)).toBeGreaterThan(0);
  });
});
