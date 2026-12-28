import { describe, expect, test } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import traverse from '../../../../../../src/engine/render/volume/shaders/vt-traverse.wgsl?raw';
import { DUST_ANCHOR_FREQ, DUST_ANCHOR_OCTAVES, DUST_ANCHOR_SET, DUST_CLOUD_SHEAR, dustAnchor, type TurnTable } from '../../../../../../src/makers/cosmos/galaxy/physics/dust/anchor';
import { defaultDustFieldParams, dustFieldUniform, dustFrame } from '../../../../../../src/makers/cosmos/galaxy/physics/dust/field';
import { GAMER_K, GAMER_OFFSETS, GAMER_DEFAULTS, GAMER_ROTATIONS, gamerCellHash, gamerFrequencies, gamerSum } from '../../../../../../src/makers/cosmos/galaxy/physics/dust/gamer';
import { VT_SYSTEM_FLOATS, VT_SYSTEM_ROWS, VtSysRow, VtSystemFloat } from '../../../../../../src/engine/render/volume/layout';
import { CELL_BIAS, originIn, placedFrame, splitCell, systemAnchor, viewSystems } from '../../../../../../src/engine/render/volume/scene/origin';
import { sceneFrame } from '../../../../../../src/universe/time/scene-frames';
import { VtTree } from '../../../../../../src/engine/render/volume/tree/index';
import { cameraFrame, defaultCamera, type CameraState } from '../../../../../../src/engine/render/camera/flight/state';

type V3 = [number, number, number];
const KPC = 3.6, PC = 1 / (1000 * KPC);
const params = { ...defaultDustFieldParams(KPC), vertical: 1 / Math.sqrt(.846), shear: 1.3 };
const uniform = dustFieldUniform(params);
const knots = Float32Array.from({ length: 16 }, (_, k) => 0.9 * Math.log(1 + 40 / (1 + k)));
const turns: TurnTable = { knots, winding: -1, maxR: Math.fround(25 / KPC) };
function lcg(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

function address(p: readonly number[], k: number, set = 0): V3 {
  const P = { ...params, topPeriod: uniform[0]!, ratio: uniform[1]!, shear: uniform[2]! * (set ? DUST_CLOUD_SHEAR : 1), vertical: uniform[3]! };
  const { q } = dustFrame(P, p as V3, r => {
    const u = Math.min(15, 15 * Math.sqrt(r / turns.maxR)), i = Math.min(14, Math.floor(u));
    return [turns.winding * (knots[i]! + (knots[i + 1]! - knots[i]!) * (u - i)), 0];
  });
  const R = GAMER_ROTATIONS[k]!, f = gamerFrequencies(P.ratio)[k]! / P.topPeriod;
  return [0, 1, 2].map(i => (R[3 * i]! * q[0] + R[3 * i + 1]! * q[1] + R[3 * i + 2]! * q[2]) * f + 17 * GAMER_OFFSETS[k]![i]! + 31 * uniform[8 + i]!) as V3;
}
const octave = (k: number, set: number) => 4 * (DUST_ANCHOR_OCTAVES + set * DUST_ANCHOR_SET + k);
const restOf = (rows: Float32Array, k: number, set = 0) => [0, 1, 2].map(i => rows[octave(k, set) + i]!);
const wordOf = (rows: Float32Array, k: number, set = 0) => new Uint32Array(rows.buffer)[octave(k, set) + 3]!;
const cellOf = (rows: Float32Array, k: number, o: readonly number[], set = 0) => address(o, k, set).map((x, i) => Math.round(x - restOf(rows, k, set)[i]!));

describe('noise anchor', () => {
  test('is the exact lattice cell and remainder of the origin', () => {
    const r = lcg(1);
    for (let n = 0; n < 200; n++) {
      const o: V3 = [(r() - .5) * 9, (r() - .5) * 9, (r() - .5) * .4];
      const rows = dustAnchor(uniform, turns, o);
      for (const set of [0, 1]) for (let k = 0; k < GAMER_K; k++) {
        const want = address(o, k, set), cell = cellOf(rows, k, o, set), rest = restOf(rows, k, set), word = wordOf(rows, k, set);
        expect(word).toBe(gamerCellHash(cell[0]!, cell[1]!, cell[2]!));
        expect(((word >>> 23) & 255) % 255).toBeGreaterThan(0);
        rest.forEach((x, i) => { expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThanOrEqual(i ? 1 : 4); });
        for (let i = 0; i < 3; i++) {
          expect(Math.abs(cell[i]! - want[i]! + rest[i]!)).toBeLessThan(1.3e-7);
        }
      }
    }
  });

  test('lattice cells of the octree survive float rows, and saturate instead of wrapping', () => {
    for (const x of [-3.25, 0, 7.5, 1e9, -1e12]) {
      const { cell, rest } = splitCell(x);
      expect(cell + rest).toBe(x);
      const f = new Float32Array(1), u = new Uint32Array(f.buffer);
      u[0] = cell + CELL_BIAS;
      expect(Number.isFinite(f[0]) && f[0]! >= 2 ** -64).toBe(true);
    }
  });

  test('the law is that of the chosen one-sum noise', () => {
    // source: gamerSum of exp/full-spectrum-field-b 038d9c25d
    const P = { ...params };
    const known = [[[1.7, -1.4, .01], 1e-6, [[.844803, 0], [1.884439, 0], [.428919, 0], [.03787, .147522]]],
      [[.3, .9, -.02], 2e-4, [[1.708004, 0], [.845725, .10629], [0, 1], [0, 1]]], [[-2.1, .4, .004], 4e-3, [[1.382819, .144276], [0, 1], [0, 1], [0, 1]]]] as const;
    for (const [p, fp, bands] of known) gamerSum(P, GAMER_DEFAULTS, p, fp).forEach((b, k) => {
      expect(b.zr).toBeCloseTo(bands[k]![0], 5);
      expect(b.su).toBeCloseTo(bands[k]![1], 5);
    });
  });
});

describe('camera origin in the tree', () => {
  const place = { rotation: [.6, -.8, 0, .8, .6, 0, 0, 0, 1], scale: .8, centre: [2, -1, .25] as V3, tidal: false };
  const frame = sceneFrame(KPC), galaxy = placedFrame(frame, place, 'g');
  const tree = new VtTree();
  tree.addSystem({ rotation: place.rotation, scale: place.scale, translation: originIn(frame, galaxy, [0, 0, 0]),
    aabbLo: [-4, -4, -1], aabbHi: [4, 4, 1], rootLevel: -1, maxLevel: 10, kpcPerUnit: KPC, tableRow: 0, eyeRow: 0 });

  test('the view transforms undo the origin, and leave the tree and every other word alone', () => {
    const origin: V3 = [2.7, .4, .26], before = tree.systemBuffer();
    const view = viewSystems(tree.systemBuffer(), [place], [originIn(frame, galaxy, origin)], origin);
    expect(tree.systemBuffer()).toEqual(before);
    const words = (a: Float32Array) => new Uint32Array(a.buffer, a.byteOffset, a.length);
    const moved = [...words(view)].flatMap((w, i) => w === words(before)[i] ? [] : [i]);
    expect(moved).toEqual([12, 13, 14, 28, 29, 30]);
    const apply = (s: Float32Array, b: number, p: readonly number[]) => [0, 1, 2].map(r =>
      s[b + r]! * p[0]! + s[b + 4 + r]! * p[1]! + s[b + 8 + r]! * p[2]! + s[b + 12 + r]!);
    const p = [.01, -.02, .03], world = p.map((x, i) => x + origin[i]!);
    const local = apply(view, VtSystemFloat.localFromView, p);
    apply(before, VtSystemFloat.localFromView, world).forEach((x, i) => expect(local[i]).toBeCloseTo(x, 6));
    apply(view, VtSystemFloat.viewFromLocal, local).forEach((x, i) => expect(x).toBeCloseTo(p[i]!, 6));
    expect(view.length).toBe(VT_SYSTEM_FLOATS);
  });

  test('a node beside the camera is placed exactly at any depth', () => {
    const local: V3 = [2.2222222, -.7654321, .0123456];
    const table = new Float32Array(4 * VT_SYSTEM_ROWS);
    table.set(uniform);
    table.set([1, turns.maxR, KPC, 1], 4 * VtSysRow.misc);
    new Uint32Array(table.buffer).set(new Uint32Array(systemAnchor(table, local).buffer), 4 * VtSysRow.anchor);
    const nodes: number[][] = [];
    const cell0 = Math.fround(.8);
    for (const level of [-1, 0, 1, 6, 10, 16, 20]) for (const d of [0, 1, -3]) nodes.push([...local.map(x => Math.floor(x / (cell0 * 2 ** (1 - level))) + d), level]);
    const code = `${traverse.replace(/atomic<u32>/g, 'u32')}
      @group(0) @binding(0) var<storage, read_write> result: array<f32>;
      @compute @workgroup_size(1) fn main() {
        ${nodes.map((n, i) => `{ var n: VtNode; n.cell = vec4i(${n.slice(0, 3).join(', ')}, ${n[3]! + 32});
          let b = vt_box_rel(0u, n); result[${3 * i}] = b.x; result[${3 * i + 1}] = b.y; result[${3 * i + 2}] = b.z; }`).join('\n')}
      }`;
    const result = new Float32Array(3 * nodes.length);
    new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, { 0: [result], 1: [tree.systemBuffer(), undefined, undefined, table] });
    nodes.forEach((n, i) => {
      const e = cell0 * 2 ** (1 - n[3]!);
      for (let a = 0; a < 3; a++) expect(Math.abs(result[3 * i + a]! - (n[a]! * e - local[a]!)), `level ${n[3]}`).toBeLessThan(3e-7 * e + 1e-13);
    });
  });

  test.each([['8 kpc', 8, 1e-6], ['1 Mpc', 1e3, 1e-5], ['1 Gpc', 1e6, 5e-3]])('a tiny camera move %s from the centre reaches the shader whole', (_name, kpc, precision) => {
    const step = 1e-3 * PC;
    const cam = (dx: number): CameraState => ({ ...defaultCamera(), mode: 'fly', flyQuat: [0, 0, 0, 1], flyPos: [kpc / KPC + dx, .1, .002] });
    const at = (dx: number) => {
      const { origin } = cameraFrame(cam(dx));
      const rows = dustAnchor(uniform, turns, origin);
      return { origin, rest: restOf(rows, 15), cell: cellOf(rows, 15, origin), word: wordOf(rows, 15), f: rows[4 * DUST_ANCHOR_FREQ + 15]! };
    };
    const a = at(0), b = at(step);
    expect(Math.abs(b.origin[0] - a.origin[0] - step)).toBeLessThan(1e-10);
    expect(b.word).toBe(gamerCellHash(b.cell[0]!, b.cell[1]!, b.cell[2]!));
    if (kpc > 25) {
      const moved = Math.hypot(...a.rest.map((x, i) => (b.cell[i]! - a.cell[i]!) + (b.rest[i]! - x)));
      expect(Math.abs(moved / (step * a.f) - 1)).toBeLessThan(precision);
    } else {
      const want = address(a.origin, 15).map((x, i) => address(b.origin, 15)[i]! - x);
      want.forEach((d, i) => expect(Math.abs((b.cell[i]! - a.cell[i]!) + (b.rest[i]! - a.rest[i]!) - d)).toBeLessThan(4e-7));
      expect(Math.hypot(...want)).toBeGreaterThan(.05);
    }
    expect(Math.fround(a.origin[0] + step) - Math.fround(a.origin[0])).not.toBeCloseTo(step, 9);
  });
});
