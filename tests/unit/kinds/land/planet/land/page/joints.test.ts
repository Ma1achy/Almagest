import { expect, it } from 'vitest';
import { onFace } from '../../../../../../../src/core/math/cube';
import type { Vec3 } from '../../../../../../../src/core/physics/frames/coordinates';
import { FlatScene } from '../../../../../../../src/engine/render/debug-picture/scene';
import type { PageMaker } from '../../../../../../../src/kinds/land/planet/land/page/maker';
import type { PageName } from '../../../../../../../src/kinds/land/planet/land/page/table';
import { FlatGround, type Patch } from '../../../../../../../src/session/things/ground';
import { type Height, patchFrom, rough, reach, bounds, over, settled, some } from '../ground/under';

const trianglesOf = ({ patches }: FlatScene) => Array.from({ length: patches.count / 3 }, (_, t) => [0, 1, 2].map(k => [0, 1, 2].map(x => patches.floats[8 * (3 * t + k) + x]! + patches.floats[8 * (3 * t + k) + 4 + x]!) as Vec3));
const wallsBetweenXandY = (triangles: Vec3[][]) => triangles.filter(corners => corners.every(c => Math.abs(c[0] - c[1]) < .01)).map(corners => corners.map(c => [(c[0] + c[1]) / Math.SQRT2, c[2]]));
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
      const triangles = trianglesOf(out), walls = wallsBetweenXandY(triangles);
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
    const walls = wallsBetweenXandY(trianglesOf(out));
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
