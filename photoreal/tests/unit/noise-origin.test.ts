// The camera origin in the noise and the octree (docs/nested-frames.md).
// The WGSL interpreter works in doubles, so this checks the algebra and the
// anchor rows; tests/noise-origin.spec.ts holds the same on a GPU in f32.
import { describe, expect, test } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import field from '../../src/shaders/photometric/dust-field.wgsl?raw';
import sample from '../../src/shaders/photometric/volume/vt-sample.wgsl?raw';
import traverse from '../../src/shaders/photometric/volume/vt-traverse.wgsl?raw';
import { CELL_BIAS, DUST_ANCHOR_OCTAVES, DUST_ANCHOR_ROWS, dustAnchor, splitCell, type TurnTable } from '../../src/photometric/physics/dust/anchor';
import { defaultDustFieldParams, dustFieldUniform, dustFrame } from '../../src/photometric/physics/dust/field';
import { GAMER_K, GAMER_OFFSETS, GAMER_ROTATIONS, gamerFrequencies } from '../../src/photometric/physics/dust/gamer';
import { VT_ANCHOR_ROWS, VT_SYSTEM_FLOATS, VT_SYSTEM_ROWS, VtSysRow, VtSystemFloat } from '../../src/photometric/volume/layout';
import { originIn, placedFrame, systemAnchor, VT_ANCHOR_LEVEL, viewSystems } from '../../src/photometric/volume/origin';
import { sceneFrame } from '../../src/photometric/scene/frames';
import { VtTree } from '../../src/photometric/volume/tree';
import { cameraFrame, defaultCamera, type CameraState } from '../../src/rosse-core/camera';
import { lcg } from './vt-fixture';

type V3 = [number, number, number];
const KPC = 3.6, PC = 1 / (1000 * KPC);
const params = { ...defaultDustFieldParams(KPC), vertical: 1 / Math.sqrt(.846), shear: 1.3 };
const uniform = dustFieldUniform(params);
const knots = Float32Array.from({ length: 16 }, (_, k) => 0.9 * Math.log(1 + 40 / (1 + k)));
const turns: TurnTable = { knots, winding: -1, maxR: Math.fround(25 / KPC) };

/** Noise address of a galaxy point in octave k, in doubles, from the field's definition. */
function address(p: readonly number[], k: number): V3 {
  const P = { ...params, topPeriod: uniform[0]!, ratio: uniform[1]!, shear: uniform[2]!, vertical: uniform[3]! };
  const { q } = dustFrame(P, p as V3, r => {
    const u = Math.min(15, 15 * Math.sqrt(r / turns.maxR)), i = Math.min(14, Math.floor(u));
    return [turns.winding * (knots[i]! + (knots[i + 1]! - knots[i]!) * (u - i)), 0];
  });
  const R = GAMER_ROTATIONS[k]!, f = gamerFrequencies(P.ratio)[k]! / P.topPeriod;
  return [0, 1, 2].map(i => (R[3 * i]! * q[0] + R[3 * i + 1]! * q[1] + R[3 * i + 2]! * q[2]) * f + 17 * GAMER_OFFSETS[k]![i]! + 31 * uniform[8 + i]!) as V3;
}
const cellOf = (rows: Float32Array, k: number) => {
  const b = 4 * (DUST_ANCHOR_OCTAVES + 2 * k);
  return [0, 1, 2].map(i => new Uint32Array(rows.buffer)[b + i]! - CELL_BIAS);
};
const restOf = (rows: Float32Array, k: number) => [0, 1, 2].map(i => rows[4 * (DUST_ANCHOR_OCTAVES + 2 * k + 1) + i]!);

describe('noise anchor', () => {
  test('is the exact lattice cell and remainder of the origin', () => {
    const r = lcg(1);
    for (let n = 0; n < 200; n++) {
      const o: V3 = [(r() - .5) * 9, (r() - .5) * 9, (r() - .5) * .4];
      const rows = dustAnchor(uniform, turns, o);
      for (let k = 0; k < GAMER_K; k++) {
        const want = address(o, k), cell = cellOf(rows, k), rest = restOf(rows, k);
        for (let i = 0; i < 3; i++) {
          // f32 of a remainder in [0, 1]: 6e-8 of a cell at any distance. The rest is the f64 reference itself.
          expect(Math.abs(cell[i]! - want[i]! + rest[i]!)).toBeLessThan(7e-8);
          expect(Number.isInteger(cell[i])).toBe(true);
        }
      }
    }
  });

  test('integers survive float rows, and saturate instead of wrapping', () => {
    for (const x of [-3.25, 0, 7.5, 1e9, -1e12]) {
      const { cell, rest } = splitCell(x);
      expect(cell + rest).toBe(x);
      const f = new Float32Array(1), u = new Uint32Array(f.buffer);
      u[0] = cell + CELL_BIAS;
      expect(Number.isFinite(f[0]) && f[0]! >= 2 ** -64).toBe(true);
    }
  });

  test('the shader reaches the same address from every origin', () => {
    const r = lcg(2), ring = turns.maxR * (9 / 15) ** 2;
    // One origin 8 kpc out, one a hair inside a knot of the backtrace, one beyond the table's end.
    for (const [x, y, z] of [[1.7, -1.4, .01], [.6 * (ring - 1e-6), .8 * (ring - 1e-6), 0], [5.6, 4.3, .2]] as V3[]) {
      const points = Array.from({ length: 12 }, (_, i) => {
        const d = 10 ** (-3 + i * .4) * PC, a = 6.28 * r();
        return [x + d * Math.cos(a), y + d * Math.sin(a), z + d * (r() - .5)] as V3;
      });
      const addresses = [[0, 0, 0], [2.5 * PC, -4 * PC, PC], [-300 * PC, 80 * PC, -20 * PC]].map(step => {
        const o: V3 = [x + step[0]!, y + step[1]!, z + step[2]!];
        const table = new Float32Array(4 * VT_SYSTEM_ROWS);
        table.set(uniform);
        table.set(knots, 4 * VtSysRow.shear);
        table.set([turns.winding, turns.maxR, KPC, 1], 4 * VtSysRow.misc);
        const rows = systemAnchor(table, o);
        new Uint32Array(table.buffer).set(new Uint32Array(rows.buffer), 4 * VtSysRow.anchor);
        const shear = sample.match(/fn dust_anchor[\s\S]*?\n\}\n(?=\n)/)![0];
        const code = `${field.replace(/^\/\/\s*#import.*$/gm, '')}
          @group(0) @binding(0) var<storage, read_write> result: array<f32>;
          @group(0) @binding(1) var<storage, read> vt_tables: array<vec4f>;
          const VT_SYS_ANCHOR: u32 = ${VtSysRow.anchor}u;
          var<private> vt_sys_row: u32 = 0u;
          var<private> u_dust_field: DustFieldParams;
          fn dust_tile(uvw: vec3f, lod: f32) -> vec4f { return vec4f(0.0); }
          ${shear}
          @compute @workgroup_size(1) fn main() {
            ${points.map((p, i) => `{ let q = dust_frame_at(vec3f(${p.map((v, k) => (v - o[k]!).toExponential(15)).join(', ')}), vt_tables[0]);
              result[${3 * i}] = q.x; result[${3 * i + 1}] = q.y; result[${3 * i + 2}] = q.z; }`).join('\n')}
          }`;
        const q = new Float32Array(3 * points.length);
        new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, { 0: [q, table] });
        return points.map((_, i) => Array.from({ length: GAMER_K }, (_, k) => {
          const R = GAMER_ROTATIONS[k]!, c = cellOf(rows, k), e = restOf(rows, k), f = rows[4 * (DUST_ANCHOR_OCTAVES + 2 * k) + 3]!;
          return [0, 1, 2].map(j => c[j]! + (e[j]! + (R[3 * j]! * q[3 * i]! + R[3 * j + 1]! * q[3 * i + 1]! + R[3 * j + 2]! * q[3 * i + 2]!) * f));
        }));
      });
      points.forEach((p, i) => {
        for (let k = 0; k < GAMER_K; k++) {
          const want = address(p, k), scale = gamerFrequencies(2)[k]! / uniform[0]!;
          addresses.forEach((a, n) => {
            const step = n === 0 ? 0 : n === 1 ? 5 * PC : 320 * PC;
            // Relative f32 precision of the offset from the origin, not of the galaxy coordinate.
            const limit = 1e-7 + 6e-7 * scale * (step + Math.hypot(p[0] - x, p[1] - y, p[2] - z));
            for (let j = 0; j < 3; j++) expect(Math.abs(a[i]![k]![j]! - want[j]!), `octave ${k} origin ${n}`).toBeLessThan(limit);
          });
        }
      });
    }
  });

  test('the layouts agree with the shaders', () => {
    const constant = (src: string, name: string) => Number(src.match(new RegExp(`const ${name}: [ui]32 = (0x[0-9a-f]+|\\d+)`))![1]);
    expect(constant(field, 'DUST_ANCHOR_ROWS')).toBe(DUST_ANCHOR_ROWS);
    expect(constant(field, 'DUST_ANCHOR_OCTAVES')).toBe(DUST_ANCHOR_OCTAVES);
    expect(constant(field, 'DUST_CELL_BIAS')).toBe(CELL_BIAS);
    expect(constant(traverse, 'VT_CELL_BIAS')).toBe(CELL_BIAS);
    expect(constant(traverse, 'VT_ANCHOR_LEVEL')).toBe(VT_ANCHOR_LEVEL);
    expect(constant(traverse, 'VT_SYS_ANCHOR')).toBe(VtSysRow.anchor);
    expect(constant(traverse, 'VT_SYS_CELL')).toBe(VtSysRow.anchor + DUST_ANCHOR_ROWS);
    expect(VtSysRow.anchor + VT_ANCHOR_ROWS).toBe(VT_SYSTEM_ROWS);
  });
});

describe('camera origin in the tree', () => {
  const place = { rotation: [.6, -.8, 0, .8, .6, 0, 0, 0, 1], scale: .8, centre: [2, -1, .25] as V3, tidal: false };
  const frame = sceneFrame(KPC), galaxy = placedFrame(frame, place, 'g');
  const tree = new VtTree();
  tree.addSystem({ rotation: place.rotation, scale: place.scale, translation: originIn(frame, galaxy, [0, 0, 0]),
    aabbLo: [-4, -4, -1], aabbHi: [4, 4, 1], rootLevel: -1, maxLevel: 10, kpcPerUnit: KPC, tableRow: 0, lightRow: 0 });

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

  test.each([['8 kpc', 8], ['1 Mpc', 1e3], ['1 Gpc', 1e6]])('a tiny camera move %s from the centre reaches the shader whole', (_name, kpc) => {
    const step = 1e-3 * PC;
    const cam = (dx: number): CameraState => ({ ...defaultCamera(), mode: 'fly', flyQuat: [0, 0, 0, 1], flyPos: [kpc / KPC + dx, .1, .002] });
    const at = (dx: number) => {
      const { origin } = cameraFrame(cam(dx));
      const local = originIn(frame, frame, origin);
      const rows = dustAnchor(uniform, null, local);
      return { origin, x: [0, 1, 2].map(i => cellOf(rows, 15)[i]! + restOf(rows, 15)[i]!), f: rows[4 * (DUST_ANCHOR_OCTAVES + 30) + 3]! };
    };
    const a = at(0), b = at(step);
    expect(Math.abs(b.origin[0] - a.origin[0] - step)).toBeLessThan(1e-10);
    // A thousandth of a parsec moves the finest octave's address by a tenth of its cell; f32 of the coordinate would lose it.
    const moved = Math.hypot(...a.x.map((x, i) => b.x[i]! - x));
    // At 1 Gpc the cells of the finest octaves saturate: no pixel resolves them from there.
    if (kpc < 1e6) expect(Math.abs(moved / (step * a.f) - 1)).toBeLessThan(2e-3);
    expect(Math.fround(a.origin[0] + step) - Math.fround(a.origin[0])).not.toBeCloseTo(step, 9);
  });
});
