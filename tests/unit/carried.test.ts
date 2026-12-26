import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { randF32 } from '../../src/core/rng';
import { PRESETS } from '../../src/photometric/procedural';
import { newMapSample, type DeformationMap, type Vec3 } from '../../src/photometric/scene/deformation';
import { OpenMap, RingMap, WindMap } from '../../src/photometric/scene/displaced';
import { buildGalaxyScene } from '../../src/photometric/scene/galaxy-spec';
import { birthplaces, carry, CARRY_CELLS, CARRY_MOST, CARRY_STORED, type CarriedField } from '../../src/photometric/volume/carried';
import { carriedContent, CarriedBricks, carriedKey, hangBricks } from '../../src/photometric/volume/carried-gpu';
import { withCarried } from '../../src/photometric/volume/carried-wgsl';
import { VT_EMPTY, VtNodeWord } from '../../src/photometric/volume/layout';
import { VT_IDENTITY } from '../../src/photometric/volume/placement';
import { VtTree } from '../../src/photometric/volume/tree';

const f16 = (h: number) => { const e = h >> 10 & 31, m = h & 1023, s = h & 32768 ? -1 : 1; return e ? s * 2 ** (e - 15) * (1 + m / 1024) : s * 2 ** -14 * m / 1024; };
/** The field at a place of the galaxy's frame, filtered as the graphics card filters it. */
function read(f: CarriedField, p: readonly number[]) {
  const S = CARRY_STORED, cell = p.map(x => Math.floor(x / f.edge));
  let b = -1;
  for (let i = 0; i < f.cells.length / 3 && b < 0; i++) if (cell.every((c, k) => c === f.cells[3 * i + k])) b = i;
  if (b < 0) return null;
  const u = p.map((x, k) => (x / f.edge - cell[k]!) * CARRY_CELLS + .5), out = new Float64Array(8);
  for (let e = 0; e < 8; e++) {
    const at = u.map((x, k) => Math.floor(x) + (e >> k & 1)), w = u.reduce((q, x, k) => q * (e >> k & 1 ? x - Math.floor(x) : 1 - x + Math.floor(x)), 1);
    const o = 4 * (at[0]! + S * (at[1]! + S * at[2]!));
    for (let k = 0; k < 4; k++) { out[k]! += w * f16(f.texels[2 * 4 * S ** 3 * b + o + k]!); out[4 + k]! += w * f16(f.texels[(2 * b + 1) * 4 * S ** 3 + o + k]!); }
  }
  const one = out[3]!;
  return { one, at: [0, 1, 2].map(k => out[k]! / one), thin: out[4]! / one, gas: out[5]! };
}
const disc = (map: Pick<DeformationMap, 'map'>, radius = 3) => ({ map, place: VT_IDENTITY, radius, gas: (r: number) => Math.exp(-r), stars: (r: number) => Math.exp(-r / .55) });
const shift: Pick<DeformationMap, 'map'> = { map(x, y, z, _hot, out) { out.x = [1.3 * x + .4, y / 1.3 - .2, z + .3 * x]; out.relax = 0; } };

describe('gas carried off its disc', () => {
  it('finds the place of origin and the thinning of a sheet that is drawn out and tilted', () => {
    const f = carry(disc(shift))!;
    expect(f.kept).toBeCloseTo(1, 4);
    expect(f.single).toBeGreaterThan(.999);
    // Area of a sheet sheared by (1.3, 0, .3) and (0, 1/1.3, 0).
    const area = Math.hypot(1.3, .3) / 1.3;
    for (const [x, y] of [[.5, .3], [-1.1, .9], [1.7, -.8], [0, 2]] as const) {
      const at = read(f, [1.3 * x + .4, y / 1.3 - .2, .3 * x])!;
      expect(at.one).toBeGreaterThan(.95);
      expect(Math.hypot(at.at[0]! - x, at.at[1]! - y)).toBeLessThan(.012);
      expect(Math.abs(at.at[2]!)).toBeLessThan(.008);
      expect(at.thin).toBeCloseTo(1 / area, 1);
      const off = read(f, [1.3 * x + .4, y / 1.3 - .2, .3 * x + .05])!;
      expect(off.at[2]!).toBeCloseTo(.05 * 1.3 / Math.hypot(1.3, .3), 2);
    }
  });
  it('lays all gas down where strands of many places meet, as gas without an origin', () => {
    // Two halves of the disc folded onto one place.
    const fold: Pick<DeformationMap, 'map'> = { map(x, y, z, _hot, out) { out.x = [Math.abs(x), y, z]; out.relax = 0; } };
    const f = carry(disc(fold))!;
    expect(f.kept).toBeCloseTo(1, 4);
    expect(f.single).toBeLessThan(.4);
    expect(read(f, [1.5, 0, 0])!.gas).toBeGreaterThan(0);
  });
  it('keeps to its bound by wider cells', () => {
    const fine = carry(disc(shift))!, coarse = carry(disc(shift), 60)!;
    expect(fine.cells.length / 3).toBeLessThanOrEqual(CARRY_MOST);
    expect(coarse.cells.length / 3).toBeLessThanOrEqual(60);
    expect(coarse.level).toBeLessThan(fine.level);
    expect(coarse.kept).toBeCloseTo(1, 4);
  });
  it('hangs its bricks on the one octree and leaves the rest of it empty', () => {
    const f = carry(disc(shift))!, tree = new VtTree(), halo = { c: [0, 0, 0] as Vec3, r: .1, z: .1 };
    tree.addSystem({ rotation: VT_IDENTITY.rotation, scale: 1, translation: [0, 0, 0], aabbLo: [-6, -6, -6], aabbHi: [6, 6, 6], rootLevel: -1, maxLevel: 10, kpcPerUnit: 5, tableRow: 0, eyeRow: 0, key: carriedKey(f) });
    hangBricks(tree, 0, f, 5, halo);
    const found = new Set<number>(), content = carriedContent(f, halo);
    for (let n = 0; n < tree.count; n++) {
      const slot = tree.word(n, VtNodeWord.carried);
      if (slot) { found.add(slot); expect(tree.level(n)).toBe(f.level); expect(tree.cell(n)).toEqual([...f.cells.subarray(3 * (slot - 6), 3 * (slot - 5))]); }
      const { lo, edge } = tree.box(n), empty = !!(tree.word(n, VtNodeWord.dust) & VT_EMPTY);
      expect(content.holds(lo, edge)).toBe(!empty);
    }
    expect(found.size).toBe(f.cells.length / 3);
    expect(CarriedBricks.of([undefined, undefined])).toBeNull();
    expect(CarriedBricks.of([undefined, f])!.first).toEqual([0, 0]);
  });
});

describe('maps of rings, second discs and wakes', () => {
  const at = (m: DeformationMap, x: number, y: number, role: 'gas' | 'star' = 'gas') => { const o = newMapSample(); m.map(x, y, 0, false, o, true, role, 1); return [...o.x]; };
  it('sends the ring outwards with time, and none without a passage', () => {
    const ring = (time: number, kick = .6) => {
      const m = new RingMap(VT_IDENTITY, { kick, size: 1.5, at: [0, 0], time, speed: 200, kpcPerUnit: 5, core: .2 });
      let best = 0, where = 0;
      for (let r = .9; r < 6; r += .02) { const crowd = .02 * r / Math.max(1e-4, Math.abs(at(m, r + .02, 0)[0]! - at(m, r, 0)[0]!)) / at(m, r, 0)[0]!; best = Math.max(best, crowd); if (crowd > 1.5) where = Math.max(where, at(m, r, 0)[0]!); }
      return { best, where };
    };
    expect(ring(110).best).toBeGreaterThan(2);
    expect(ring(170).where).toBeGreaterThan(ring(110).where + .4);
    expect(at(new RingMap(VT_IDENTITY, { kick: 0, size: 1.5, at: [0, 0], time: 170, speed: 200, kpcPerUnit: 5, core: .2 }), 1.2, .4)).toEqual([1.2, .4, 0]);
  });
  it('leaves the stars where they are in a wind, and takes the outer gas furthest', () => {
    const m = new WindMap(VT_IDENTITY, { strength: .9, angle: .5, dip: .5, reach: 6, seed: 3, winding: 1 });
    expect(at(m, 1.6, .9, 'star')).toEqual([1.6, .9, 0]);
    const gone = (r: number) => { let t = 0; for (let k = 0; k < 24; k++) { const f = k * Math.PI / 12, p = at(m, r * Math.cos(f), r * Math.sin(f)); t += Math.hypot(p[0]! - r * Math.cos(f), p[1]! - r * Math.sin(f), p[2]!); } return t / 24; };
    expect(gone(.2)).toBeLessThan(.06);
    expect(gone(2.5)).toBeGreaterThan(gone(1.2));
    expect(gone(2.5)).toBeGreaterThan(1.5);
  });
  it('opens the middle of a second disc', () => {
    const m = new OpenMap(VT_IDENTITY, { inner: 1.15, share: .55, warp: 0, node: 0 });
    expect(Math.hypot(...at(m, 1e-3, 0))).toBeCloseTo(1.15, 2);
    expect(Math.hypot(...at(m, 2, 0))).toBeCloseTo(2.25, 6);
  });
});

describe('nothing where it is off', () => {
  it('leaves a plain galaxy without a map, and the shared shaders without a word of it', () => {
    for (const p of [PRESETS.spiral, PRESETS.barred, PRESETS.elliptical]) expect(buildGalaxyScene(p).galaxies.map(g => g.map)).toEqual([null]);
    const root = new URL('../../src/shaders/photometric/', import.meta.url);
    for (const name of readdirSync(root, { recursive: true }) as string[]) if (name.endsWith('.wgsl') && !name.endsWith('carried.wgsl')) expect(readFileSync(new URL(name, root), 'utf8')).not.toMatch(/\bcg_/);
  });
  it('says so when the march has lost the places it is put in', () => {
    expect(() => withCarried('fn main() {}', '')).toThrow(/lost the place/);
  });
});

it('gives births to the gas that was pressed together, from places that do not hang on the moment', () => {
  // What lay between 1 and 2 is pressed on a ring round 1.5; inside, the gas is drawn out. `way`: how far that has gone.
  const to = (r: number) => r < 1 ? 1.4 * r : r < 2 ? 1.4 + .2 * (r - 1) : r - .4;
  const map = (way: number) => ({ kind: 'tidal', scale: 1, map: (x: number, y: number, z: number, _h: boolean, out: { x: Vec3 }) => { const r = Math.hypot(x, y), k = 1 + way * (to(r) / Math.max(r, 1e-9) - 1); out.x[0] = k * x; out.x[1] = k * y; out.x[2] = z; } }) as unknown as DeformationMap;
  const column = (r: number) => 20 * Math.exp(-r), groups: [number, number][] = [];
  for (let i = 0; i < 6000; i++) {
    // Drawn as the disc at rest bears them.
    let r = 0, k = 0; do { r = 3 * randF32(9, 1, i, k++); } while (randF32(9, 2, i, k) * 8 > r * column(r) / (1 + (12 / column(r)) ** 3));
    const f = 6.283 * randF32(9, 3, i, 0); groups.push([r * Math.cos(f), r * Math.sin(f)]);
  }
  const at = (way: number) => { const place = birthplaces(map(way), VT_IDENTITY, column, 3, 5); return groups.map(([x, y], i) => place(x, y, i)); };
  const shares = (g: ReturnType<typeof at>) => { const s = [0, 0, 0]; for (const [x, y, w] of g) { const r = Math.hypot(x, y); s[r < 1 ? 0 : r < 2 ? 1 : 2]! += w / groups.length; } return s; };
  const before = groups.reduce((n, [x, y]) => n + +(Math.hypot(x, y) < 1), 0) / groups.length, rest = at(0), moved = at(1), next = at(.99);
  expect(shares(rest)[0]).toBeCloseTo(before, 1);
  expect(shares(moved)[0]! / shares(rest)[0]!).toBeLessThan(.8);
  expect(shares(moved)[1]! / shares(rest)[1]!).toBeGreaterThan(1.5);
  moved.forEach(([x, y, w], i) => { expect([x, y]).toEqual([rest[i]![0], rest[i]![1]]); expect(Math.abs(w - next[i]![2])).toBeLessThan(.15 * w + .02); });
});
