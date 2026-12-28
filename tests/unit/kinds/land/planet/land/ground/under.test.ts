import { expect, it } from 'vitest';
import { CELLS, axisOf, direction, faceOf, nodeAt, onFace } from '../../../../../../../src/core/math/cube';
import type { Vec3 } from '../../../../../../../src/core/physics/frames/coordinates';
import { FlatScene } from '../../../../../../../src/engine/render/debug-picture/scene';
import type { GroundView } from '../../../../../../../src/kinds/land/planet/land/ground/ask';
import type { PageMaker } from '../../../../../../../src/kinds/land/planet/land/page/maker';
import { samplePatch } from '../../../../../../../src/kinds/land/planet/land/ground/patch';
import { world } from '../../../../../../../src/makers/land/planet-sites/land/ground/relief';
import type { PageName } from '../../../../../../../src/kinds/land/planet/land/page/table';
import { FlatGround, SIDE, type Patch } from '../../../../../../../src/session/things/ground';

type Height = (face: number, level: number, u: number, v: number) => number;
const patchFrom = (height: Height, { face, level, i, j }: PageName): Patch => {
  const heightM = new Float64Array((SIDE + 1) ** 2);
  for (let y = 0, n = 0; y <= SIDE; y++) for (let x = 0; x <= SIDE; x++, n++) heightM[n] = height(face, level, nodeAt(level, i * CELLS + x * CELLS / SIDE), nodeAt(level, j * CELLS + y * CELLS / SIDE));
  return { heightM, lowM: Math.min(...heightM), highM: Math.max(...heightM), shares: new Float32Array(25), waters: new Float32Array(25), names: [], warmthK: undefined, rainMYear: undefined };
};
const rough = (radiusM: number): Height => (face, level, u, v) => {
  const d = direction(face, u, v);
  let h = 0;
  for (let k = 0, f = 9; k <= level + 1 && k < 14; k++, f *= 2.13) h += .12 * radiusM / f * Math.sin(f * d[0] + k) * Math.sin(f * d[1] + 2 * k) * Math.sin(f * d[2] + 3 * k);
  return h;
};
const key = (n: PageName) => [n.face, n.level, n.i, n.j].join('/');

interface Drawn { name: PageName; points: Vec3[] }
function nameOf(points: Vec3[], level: number): PageName {
  const m = points[12]!, f = faceOf([m[0], m[1], m[2]]), n = 2 ** level;
  return { ball: 0, face: f.face, level, i: Math.floor((f.u + 1) / 2 * n), j: Math.floor((f.v + 1) / 2 * n) };
}
function picture(ground: FlatGround, view: GroundView) {
  const drawn = new Map<string, Drawn>();
  ground.draw(new FlatScene(), 0, view, { add: (_f, points, level) => { const name = nameOf(points, level); drawn.set(key(name), { name, points }); } });
  ground.end();
  return drawn;
}
function reach({ name: { face, level, i, j }, points }: Drawn, u: number, v: number) {
  const n = 2 ** level, x = ((u + 1) / 2 * n - i) * SIDE, y = ((v + 1) / 2 * n - j) * SIDE, a = Math.max(0, Math.min(SIDE - 1, Math.floor(x))), b = Math.max(0, Math.min(SIDE - 1, Math.floor(y)));
  const fx = x - a, fy = y - b, o = b * (SIDE + 1) + a, one = (k: number) => 1 / Math.abs(points[k]![axisOf(face)]!);
  const q = fx + fy <= 1 ? (1 - fx - fy) * one(o) + fx * one(o + 1) + fy * one(o + SIDE + 1) : (fx + fy - 1) * one(o + SIDE + 2) + (1 - fx) * one(o + SIDE + 1) + (1 - fy) * one(o + 1);
  return Math.hypot(...onFace(face, u, v)) / q;
}
const parentOf = (n: PageName) => ({ ...n, level: n.level - 1, i: n.i >> 1, j: n.j >> 1 });
const bounds = ({ level, i, j }: PageName) => [2 * i / 2 ** level - 1, 2 * j / 2 ** level - 1, 2 / 2 ** level] as const;

function through(drawn: Map<string, Drawn>) {
  let most = -Infinity, apart = 0;
  for (const fine of drawn.values()) {
    const [u0, v0, w] = bounds(fine.name);
    for (let name = fine.name; name.level;) {
      name = parentOf(name);
      const coarse = drawn.get(key(name))!;
      for (let y = 0; y <= 12; y++) for (let x = 0; x <= 12; x++) {
        const u = u0 + w * x / 12, v = v0 + w * y / 12;
        most = Math.max(most, reach(coarse, u, v) - reach(fine, u, v));
      }
      apart = Math.max(apart, fine.name.level - name.level);
    }
  }
  return { most, apart };
}

const over = (at: Vec3, upM: number, radiusM: number): GroundView => {
  const l = Math.hypot(...at), n = at.map(x => x / l) as Vec3, e = Math.abs(n[2]) < .9 ? [-n[1], n[0], 0] : [0, -n[2], n[1]], el = Math.hypot(...e), right = e.map(x => x / el) as Vec3;
  const ahead: Vec3 = [n[1] * right[2] - n[2] * right[1], n[2] * right[0] - n[0] * right[2], n[0] * right[1] - n[1] * right[0]];
  const back = n.map((x, k) => (x - ahead[k]!) / Math.SQRT2) as Vec3, down = n.map((x, k) => -(x + ahead[k]!) / Math.SQRT2) as Vec3;
  return { eye: n.map(x => x * (radiusM + upM) / 1000) as Vec3, axes: [right, down, back], focalPx: 900, widthPx: 1512, heightPx: 945 };
};

function settled(height: Height, radiusM: number, view: GroundView, never: (n: PageName) => boolean) {
  const ground = new FlatGround({ seed: 1, gravity: 9.8, oldestGyr: 4 }, radiusM, () => {}, { stop() {}, ask: (job, done) => { if (!never(job as unknown as PageName)) done(patchFrom(height, job as unknown as PageName), 0); } } as PageMaker<Patch>);
  let drawn = picture(ground, view), before = -1;
  for (let i = 0; i < 300 && drawn.size !== before; i++) { before = drawn.size; picture(ground, view); drawn = picture(ground, view); }
  return { ground, drawn };
}
const some = (share: number) => (n: PageName) => n.level > 0 && (Math.imul(n.i + 1, 0x9e3779b1) ^ Math.imul(n.j + 7, 0x85ebca6b) ^ Math.imul(8 * n.level + n.face, 0xc2b2ae35)) >>> 0 < share * 2 ** 32;

const breathe = () => new Promise(done => setTimeout(done));

const PLACES: Vec3[] = [[1, .1, .2], [-1, .97, .3], [.2, 1, -.1], [.1, -1, .98], [.3, .2, 1], [-.99, -1, -.98]];

it('keeps every coarser patch under the finer ones, on rough land, all six faces, with patches missing', async () => {
  const R = 1e5;
  const faces = new Set<number>();
  let apart = 0, joints = 0;
  for (const [n, place] of PLACES.entries()) for (const share of [0, .15, .5]) {
    const { ground, drawn } = settled(rough(R), R, over(place, 300, R), some(share));
    const seen = through(drawn);
    expect(seen.most, `place ${n}, ${share} missing`).toBeLessThan(1e-6);
    apart = Math.max(apart, seen.apart);
    for (const { name } of drawn.values()) {
      faces.add(name.face);
      if (name.level) expect(drawn.has(key(parentOf(name)))).toBe(true);
    }
    for (const { name } of drawn.values()) if (name.level > 2) {
      const beside = { ...name, i: name.i + 1 };
      if (beside.i < 2 ** name.level && !drawn.has(key(beside)) && !drawn.has(key(parentOf(beside))) && drawn.has(key(parentOf(parentOf(beside))))) joints++;
    }
    ground.close();
    await breathe();
  }
  expect(faces.size).toBe(6);
  expect(apart).toBeGreaterThan(4);
  expect(joints).toBeGreaterThan(0);
}, 600000);

const trianglesOf = ({ patches }: FlatScene) => Array.from({ length: patches.count / 3 }, (_, t) => [0, 1, 2].map(k => [0, 1, 2].map(x => patches.floats[8 * (3 * t + k) + x]! + patches.floats[8 * (3 * t + k) + 4 + x]!) as Vec3));
const wallsBetweenXandY = (out: FlatScene) => trianglesOf(out).filter(corners => corners.every(c => Math.abs(c[0] - c[1]) < .01)).map(corners => corners.map(c => [(c[0] + c[1]) / Math.SQRT2, c[2]]));
const inside = (p: number[], [a, b, c]: number[][]) => {
  const side = (m: number[], n: number[]) => (n[0]! - m[0]!) * (p[1]! - m[1]!) - (n[1]! - m[1]!) * (p[0]! - m[0]!), s = [side(a!, b!), side(b!, c!), side(c!, a!)];
  return s.every(x => x >= -1e-3) || s.every(x => x <= 1e-3);
};
function hit(triangles: Vec3[][], way: Vec3) {
  const l = Math.hypot(...way), d = way.map(x => x / l) as Vec3;
  const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  let most = 0;
  for (const [a, b, c] of triangles) {
    // source: Moeller and Trumbore, ray and triangle
    const e = b!.map((x, i) => x - a![i]!) as Vec3, f = c!.map((x, i) => x - a![i]!) as Vec3, p = cross(d, f), det = dot(e, p);
    if (Math.abs(det) < 1e-6) continue;
    const from = a!.map(x => -x) as Vec3, u = dot(from, p) / det, q = cross(from, e), v = dot(d, q) / det;
    if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) most = Math.max(most, dot(f, q) / det);
  }
  return most;
}

it('has the ball itself stand, lowered, for a face that is not made: no hole with any set of faces missing', () => {
  for (const R of [1e5, 6.4e6]) {
    const hills = rough(R), height: Height = (face, level, u, v) => .02 * hills(face, level, u, v), view = over([1, 1.001, .999], 300, R);
    for (let missing = 0; missing < 64; missing += R > 1e6 ? 1 : 9) {
      let made = 0;
      const ground = new FlatGround({ seed: 1, gravity: 9.8, oldestGyr: 4 }, R, () => {}, { stop() {}, ask: (job, done) => {
        const name = job as unknown as PageName;
        if (name.level === 0 && !(missing >> name.face & 1)) { made++; done(patchFrom(height, name), 0); }
      } } as PageMaker<Patch>);
      const out = new FlatScene();
      for (let k = 0; k < 3; k++) { out.clear(); ground.draw(out, 0, view); ground.end(); }
      expect(made).toBe(6 - missing.toString(2).replace(/0/g, '').length);
      const triangles = trianglesOf(out), walls = wallsBetweenXandY(out);
      for (let face = 0; face < 6; face++) for (const [u, v] of [[0, 0], [.99, .99], [-.99, .3], [.5, -.99]] as const) {
        const reached = hit(triangles, onFace(face, u, v) as Vec3);
        expect(reached, `missing ${missing}, face ${face}`).toBeGreaterThan(.9 * R);
        if (missing >> face & 1) expect(reached).toBeLessThan(R - Math.min(30_000, R / 32) + 1);
      }
      if ((missing & 1) !== (missing >> 2 & 1)) for (let k = 1; k < 200; k++) {
        const z = -.99 + 1.98 * k / 200, way: Vec3 = [1, 1, z], n = Math.hypot(...way);
        const sides = [hit(triangles, [1, 1 - 1e-7, z]), hit(triangles, [1 - 1e-7, 1, z])];
        const mid = (sides[0]! + sides[1]!) / 2 / n;
        if (Math.abs(sides[0]! - sides[1]!) > 1) expect(walls.some(w => inside([mid * Math.SQRT2, mid * z], w)), `missing ${missing}, at z ${z}`).toBe(true);
      }
      ground.close();
    }
  }
}, 600000);

it('closes the joint between levels on either side of an edge of the cube', () => {
  const R = 1e5;
  let cracks = 0;
  for (const share of [0, .3]) {
    const view = over([1, 1.001, .999], 300, R), { ground, drawn } = settled(rough(R), R, view, some(share));
    const out = new FlatScene();
    ground.draw(out, 0, view);
    const walls = wallsBetweenXandY(out);
    const finest = (face: number, u: number, v: number) => [...drawn.values()].filter(({ name }) => { const [u0, v0, w] = bounds(name); return name.face === face && u >= u0 && u <= u0 + w && v >= v0 && v <= v0 + w; }).sort((a, b) => b.name.level - a.name.level)[0]!;
    for (let k = 0; k < 4000; k++) {
      const z = -.999 + 1.998 * k / 3999, ha = reach(finest(0, 1, z), 1, z), hb = reach(finest(2, z, 1), z, 1);
      if (Math.abs(ha - hb) < .1) continue;
      cracks++;
      const mid = (ha + hb) / 2 / Math.hypot(1, 1, z), p = [mid * Math.SQRT2, mid * z];
      expect(walls.some(w => inside(p, w)), `at z ${z}`).toBe(true);
    }
    ground.close();
  }
  expect(cracks).toBeGreaterThan(0);
}, 600000);

it('keeps the coarser under the finer on the land of a world', async () => {
  const R = 1.7e6;
  for (const [seed, place] of [[3, PLACES[0]!], [11, PLACES[3]!]] as const) {
    const w = world({ seed, gravity: 1.6, oldestGyr: 4 }, R), made = new Map<string, Patch>();
    const ground = new FlatGround({ seed, gravity: 1.6, oldestGyr: 4 }, R, () => {}, { stop() {}, ask: (job, done) => {
      const patch = made.get(key(job as unknown as PageName)) ?? samplePatch(w, job, SIDE);
      made.set(key(job as unknown as PageName), patch); done(patch, 0);
    } } as PageMaker<Patch>);
    const view = over(place, 2000, R);
    let drawn = picture(ground, view);
    for (let i = 0, before = -1; i < 40 && drawn.size !== before; i++) { before = drawn.size; picture(ground, view); drawn = picture(ground, view); await breathe(); }
    const seen = through(drawn);
    expect(seen.apart).toBeGreaterThan(4);
    expect(seen.most).toBeLessThan(1e-6);
    ground.close();
  }
}, 600000);

function tops(drawn: Map<string, Drawn>, { eye, axes: [right, down, back], focalPx, widthPx, heightPx }: GroundView, radiusM: number) {
  const out: number[] = [], from = eye.map(x => x * 1000);
  for (let y = 0; y < 63; y++) for (let x = 0; x < 100; x++) {
    const px = ((x + .5) / 100 - .5) * widthPx, py = ((y + .5) / 63 - .5) * heightPx;
    const way = [0, 1, 2].map(i => right[i]! * px + down[i]! * py - back[i]! * focalPx), l = Math.hypot(...way), u = way.map(v => v / l);
    const b = u.reduce((s, v, i) => s + v * from[i]!, 0), d = b * b - from.reduce((s, v) => s + v * v, 0) + radiusM ** 2;
    if (d < 0 || -b - Math.sqrt(d) < 0) { out.push(-1); continue; }
    const f = faceOf(from.map((e, i) => e + u[i]! * (-b - Math.sqrt(d))) as Vec3);
    let level = -1;
    for (let k = 0; k < 20; k++) if (drawn.has([f.face, k, Math.floor((f.u + 1) / 2 * 2 ** k), Math.floor((f.v + 1) / 2 * 2 ** k)].join('/'))) level = k;
    out.push(level);
  }
  return out;
}

it('changes no more than a twentieth of the picture at once, coming down and going up in small steps', async () => {
  const R = 1e6, due: (() => void)[] = [], hills = rough(R), height: Height = (face, level, u, v) => .02 * hills(face, level, u, v);
  const ground = new FlatGround({ seed: 1, gravity: 9.8, oldestGyr: 4 }, R, () => {}, { stop() {}, ask: (job, done) => { due.push(() => done(patchFrom(height, job as unknown as PageName), 0)); } } as PageMaker<Patch>);
  const ups: number[] = [];
  for (let up = 3e6; up > 500; up /= 1.02) ups.push(up);
  let before: Map<string, Drawn> | undefined, worst = 0, seed = 7;
  const step = (up: number) => {
    const view = over([1, .2, .1], up, R);
    for (let k = 0; k < 24 && due.length; k++) due.splice((seed = Math.imul(seed, 48271) >>> 0) % due.length, 1)[0]!();
    const drawn = picture(ground, view);
    if (before) {
      const was = tops(before, view, R), now = tops(drawn, view, R);
      worst = Math.max(worst, now.filter((level, k) => level !== was[k]).length / now.length);
    }
    before = drawn;
  };
  for (let i = 0; i < 100; i++) step(ups[0]!);
  worst = 0;
  for (const up of [...ups, ...[...ups].reverse()]) { step(up); await breathe(); }
  console.log('Most of the picture changed at once', worst);
  expect(worst).toBeLessThan(.05);
  ground.close();
}, 600000);

it('shows each finer patch as soon as it is there: one that is late holds back its own ground alone', async () => {
  const R = 1e6, hills = rough(R), height: Height = (face, level, u, v) => .02 * hills(face, level, u, v), view = over([1, .2, .1], 3000, R);
  const whole = settled(height, R, view, () => false), seen = tops(whole.drawn, view, R);
  whole.ground.close();
  const share = (name: PageName) => tops(new Map([[key(name), { name, points: [] }]]), view, R).filter(level => level >= 0).length / seen.length;
  const back = view.axes[2], e = view.eye.map(x => x * 1000), way = back.map(x => -x), b = way.reduce((s, x, i) => s + x * e[i]!, 0);
  const hit = e.map((x, i) => x + way[i]! * (-b - Math.sqrt(b * b - e.reduce((s, x) => s + x * x, 0) + R * R))) as Vec3, f = faceOf(hit);
  let worst = 0, held = 0;
  for (let level = 2; level <= 9; level++) {
    const i = Math.floor((f.u + 1) / 2 * 2 ** (level - 1)), j = Math.floor((f.v + 1) / 2 * 2 ** (level - 1));
    const family = [0, 1, 2, 3].map(q => ({ ball: 0, face: f.face, level, i: 2 * i + (q & 1), j: 2 * j + (q >> 1) }));
    const late = family.reduce((a, b) => share(b) < share(a) ? b : a);
    if (share(late) > .03 || !whole.drawn.has(key(late))) continue;
    held++;
    let wait = true;
    const waiting: (() => void)[] = [];
    const ground = new FlatGround({ seed: 1, gravity: 9.8, oldestGyr: 4 }, R, () => {}, { stop() {}, ask: (job, done) => {
      const tell = () => done(patchFrom(height, job as unknown as PageName), 0);
      if (wait && key(job as unknown as PageName) === key(late)) waiting.push(tell); else tell();
    } } as PageMaker<Patch>);
    let drawn = picture(ground, view);
    for (let k = 0; k < 60; k++) drawn = picture(ground, view);
    wait = false;
    for (const tell of waiting.splice(0)) tell();
    for (let k = 0; k < 30; k++) {
      const was = tops(drawn, view, R), now = tops(drawn = picture(ground, view), view, R);
      worst = Math.max(worst, now.filter((l, n) => l !== was[n]).length / now.length);
    }
    ground.close();
    await breathe();
  }
  console.log('Held back', held, 'and at most this much of the picture changed as they came', worst);
  expect(held).toBeGreaterThan(2);
  expect(worst).toBeLessThan(.05);
}, 600000);

it('asks for the ground under the feet before any that only has its middle nearer', () => {
  const R = 1e6, height = rough(R), view = over([1, .9, .2], 3000, R), { ground: whole, drawn } = settled(height, R, view, () => false);
  whole.close();
  const under = faceOf(view.eye as Vec3);
  const level = 6, asked: PageName[] = [];
  const ground = new FlatGround({ seed: 1, gravity: 9.8, oldestGyr: 4 }, R, () => {}, { stop() {}, ask: (job, done) => {
    const name = job as unknown as PageName;
    if (name.level === level) asked.push(name); else done(patchFrom(height, name), 0);
  } } as PageMaker<Patch>);
  for (let k = 0; k < 40; k++) picture(ground, view);
  expect(drawn.size).toBeGreaterThan(100);
  expect(asked.length).toBeGreaterThan(8);
  const n = 2 ** level;
  expect(asked[0]).toMatchObject({ face: under.face, i: Math.floor((under.u + 1) / 2 * n), j: Math.floor((under.v + 1) / 2 * n) });
  ground.close();
}, 600000);

it('leaves the true heights to whoever stands on them, and sinks nothing that stands alone', () => {
  const R = 1e5, height = rough(R);
  const { ground, drawn } = settled(height, R, over(PLACES[0]!, 300, R), () => false);
  const fine = [...drawn.values()].filter(d => d.name.level && !drawn.has(key({ ...d.name, level: d.name.level + 1, i: 2 * d.name.i, j: 2 * d.name.j })));
  expect(fine.length).toBeGreaterThan(20);
  for (const { name, points } of fine) {
    const children = [0, 1, 2, 3].some(q => drawn.has(key({ ...name, level: name.level + 1, i: 2 * name.i + (q & 1), j: 2 * name.j + (q >> 1) })));
    if (children) continue;
    const patch = patchFrom(height, name);
    points.forEach((p, n) => expect(Math.hypot(...p)).toBeCloseTo(R + patch.heightM[n]!, 3));
  }
  ground.close();
}, 600000);
