import { CELLS, axisOf, direction, faceOf, nodeAt, onFace } from '../../../../../../../src/core/math/geometry/cube';
import type { Vec3 } from '../../../../../../../src/core/physics/frames/coordinates';
import { FlatScene } from '../../../../../../../src/engine/render/debug-picture/scene';
import { COVERED_AT } from '../../../../../../../src/engine/render/matter/surface/soil';
import type { GroundView } from '../../../../../../../src/kinds/land/planet/land/ground/ask';
import type { PageMaker } from '../../../../../../../src/kinds/land/planet/land/page/maker';
import type { PageName } from '../../../../../../../src/kinds/land/planet/land/page/table';
import { FlatGround, SIDE, type Patch } from '../../../../../../../src/session/things/ground';

export type Height = (face: number, level: number, u: number, v: number) => number;
export const patchFrom = (height: Height, { face, level, i, j }: PageName): Patch => {
  const heightM = new Float64Array((SIDE + 1) ** 2);
  for (let y = 0, n = 0; y <= SIDE; y++) for (let x = 0; x <= SIDE; x++, n++) heightM[n] = height(face, level, nodeAt(level, i * CELLS + x * CELLS / SIDE), nodeAt(level, j * CELLS + y * CELLS / SIDE));
  return { heightM, lowM: Math.min(...heightM), highM: Math.max(...heightM), shares: new Float32Array(25), waters: new Float32Array(25), names: [], warmthK: undefined, rainMYear: undefined };
};
export const rough = (radiusM: number): Height => (face, level, u, v) => {
  const d = direction(face, u, v);
  let h = 0;
  for (let k = 0, f = 9; k <= level + 1 && k < 14; k++, f *= 2.13) h += .12 * radiusM / f * Math.sin(f * d[0] + k) * Math.sin(f * d[1] + 2 * k) * Math.sin(f * d[2] + 3 * k);
  return h;
};
export const key = (n: PageName) => [n.face, n.level, n.i, n.j].join('/');

export interface Drawn { name: PageName; points: Vec3[]; cut?: number; relief?: Float32Array }
function nameOf(points: Vec3[], level: number): PageName {
  const m = points[12]!, f = faceOf([m[0], m[1], m[2]]), n = 2 ** level;
  return { ball: 0, face: f.face, level, i: Math.floor((f.u + 1) / 2 * n), j: Math.floor((f.v + 1) / 2 * n) };
}
export function picture(ground: FlatGround, view: GroundView) {
  const drawn = new Map<string, Drawn>();
  const out = new FlatScene();
  for (const patch of ground.select(view)) ground.flat(out, 0, patch, view, { add: (_f, points, level) => {
    const name = nameOf(points, level);
    drawn.set(key(name), { name, points, cut: patch.edges >> COVERED_AT & 15, relief: ground.page(patch)?.relief });
  } });
  ground.end();
  return drawn;
}
export function reach({ name: { face, level, i, j }, points }: Drawn, u: number, v: number) {
  const n = 2 ** level, x = ((u + 1) / 2 * n - i) * SIDE, y = ((v + 1) / 2 * n - j) * SIDE, a = Math.max(0, Math.min(SIDE - 1, Math.floor(x))), b = Math.max(0, Math.min(SIDE - 1, Math.floor(y)));
  const fx = x - a, fy = y - b, o = b * (SIDE + 1) + a, one = (k: number) => 1 / Math.abs(points[k]![axisOf(face)]!);
  const q = fx + fy <= 1 ? (1 - fx - fy) * one(o) + fx * one(o + 1) + fy * one(o + SIDE + 1) : (fx + fy - 1) * one(o + SIDE + 2) + (1 - fx) * one(o + SIDE + 1) + (1 - fy) * one(o + 1);
  return Math.hypot(...onFace(face, u, v)) / q;
}
export const parentOf = (n: PageName) => ({ ...n, level: n.level - 1, i: n.i >> 1, j: n.j >> 1 });
export const bounds = ({ level, i, j }: PageName) => [2 * i / 2 ** level - 1, 2 * j / 2 ** level - 1, 2 / 2 ** level] as const;

/** Whether finer pages stand on all four quarters; of any other page the picture leaves out the quarters that finer ones stand on. */
export const whollyCovered = (drawn: Map<string, Drawn>, { face, level, i, j }: PageName) =>
  [0, 1, 2, 3].every(q => drawn.has(key({ ball: 0, face, level: level + 1, i: 2 * i + (q & 1), j: 2 * j + (q >> 1) })));

/** Pages that a coarser one still draws over the same place, and quarters left out with no finer page on them. */
export function twiceAndNever(drawn: Map<string, Drawn>) {
  const quarter = ({ i, j }: PageName) => (i & 1) + 2 * (j & 1), twice: string[] = [], never: string[] = [];
  let apart = 0;
  for (const { name, cut } of drawn.values()) {
    for (let below = name; below.level; below = parentOf(below)) {
      const above = parentOf(below);
      apart = Math.max(apart, name.level - above.level);
      if (!(drawn.get(key(above))!.cut! >> quarter(below) & 1)) twice.push(key(name) + ' in ' + key(above));
    }
    for (let q = 0; q < 4; q++) if (cut! >> q & 1 && !drawn.has(key({ ...name, level: name.level + 1, i: 2 * name.i + (q & 1), j: 2 * name.j + (q >> 1) }))) never.push(key(name) + ' quarter ' + q);
  }
  return { twice, never, apart };
}

export const over = (at: Vec3, upM: number, radiusM: number): GroundView => {
  const l = Math.hypot(...at), n = at.map(x => x / l) as Vec3, e = Math.abs(n[2]) < .9 ? [-n[1], n[0], 0] : [0, -n[2], n[1]], el = Math.hypot(...e), right = e.map(x => x / el) as Vec3;
  const ahead: Vec3 = [n[1] * right[2] - n[2] * right[1], n[2] * right[0] - n[0] * right[2], n[0] * right[1] - n[1] * right[0]];
  const back = n.map((x, k) => (x - ahead[k]!) / Math.SQRT2) as Vec3, down = n.map((x, k) => -(x + ahead[k]!) / Math.SQRT2) as Vec3;
  return { eye: n.map(x => x * (radiusM + upM) / 1000) as Vec3, axes: [right, down, back], focalPx: 900, widthPx: 1512, heightPx: 945 };
};

export function settled(height: Height, radiusM: number, view: GroundView, never: (n: PageName) => boolean) {
  const ground = new FlatGround({ seed: 1, gravity: 9.8, oldestGyr: 4 }, radiusM, () => {}, { stop() {}, ask: (job, done) => { if (!never(job as unknown as PageName)) done(patchFrom(height, job as unknown as PageName), 0); } } as PageMaker<Patch>);
  let drawn = picture(ground, view), before = -1;
  for (let i = 0; i < 300 && drawn.size !== before; i++) { before = drawn.size; picture(ground, view); drawn = picture(ground, view); }
  return { ground, drawn };
}
export const some = (share: number) => (n: PageName) => n.level > 0 && (Math.imul(n.i + 1, 0x9e3779b1) ^ Math.imul(n.j + 7, 0x85ebca6b) ^ Math.imul(8 * n.level + n.face, 0xc2b2ae35)) >>> 0 < share * 2 ** 32;

export const breathe = () => new Promise<void>(done => setImmediate(done));

export const PLACES: Vec3[] = [[1, .1, .2], [-1, .97, .3], [.2, 1, -.1], [.1, -1, .98], [.3, .2, 1], [-.99, -1, -.98]];
