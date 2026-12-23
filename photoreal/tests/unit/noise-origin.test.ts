// The camera origin in the noise and the octree (docs/nested-frames.md).
// The WGSL interpreter works in doubles, so this checks the algebra and the
// anchor rows; tests/noise-origin.spec.ts holds the same on a GPU in f32.
import { describe, expect, test } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import field from '../../src/shaders/photometric/dust-field.wgsl?raw';
import sample from '../../src/shaders/photometric/volume/vt-sample.wgsl?raw';
import traverse from '../../src/shaders/photometric/volume/vt-traverse.wgsl?raw';
import { DUST_ANCHOR_AGE, DUST_ANCHOR_FREQ, DUST_ANCHOR_OCTAVES, DUST_ANCHOR_ROWS, DUST_ANCHOR_SET, DUST_ANCHOR_TURNS, DUST_CLOUD_SHEAR, dustAnchor, type TurnTable } from '../../src/photometric/physics/dust/anchor';
import { defaultDustFieldParams, dustFieldUniform, eddyFrame, eddyShear } from '../../src/photometric/physics/dust/field';
import { GAMER_K, GAMER_OFFSETS, GAMER_ROTATIONS, gamerCellHash, gamerFrequencies } from '../../src/photometric/physics/dust/gamer';
import { VT_ANCHOR_ROWS, VT_SYSTEM_FLOATS, VT_SYSTEM_ROWS, VtSysRow, VtSystemFloat } from '../../src/photometric/volume/layout';
import { CELL_BIAS, originIn, placedFrame, splitCell, systemAnchor, VT_ANCHOR_LEVEL, viewSystems } from '../../src/photometric/volume/origin';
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

/** Noise address of a galaxy point in octave k, in doubles, from the field's definition. set 1: a named cloud's shear. */
function address(p: readonly number[], k: number, set = 0): V3 {
  const P = { ...params, topPeriod: uniform[0]!, ratio: uniform[1]!, shear: uniform[2]! * (set ? DUST_CLOUD_SHEAR : 1), vertical: uniform[3]! };
  const { q } = eddyFrame(P, p as V3, eddyShear(P, p as V3, r => {
    const u = Math.min(15, 15 * Math.sqrt(r / turns.maxR)), i = Math.min(14, Math.floor(u));
    return [turns.winding * (knots[i]! + (knots[i + 1]! - knots[i]!) * (u - i)), 0];
  }), gamerFrequencies(P.ratio)[k]!);
  const R = GAMER_ROTATIONS[k]!, f = gamerFrequencies(P.ratio)[k]! / P.topPeriod;
  return [0, 1, 2].map(i => (R[3 * i]! * q[0] + R[3 * i + 1]! * q[1] + R[3 * i + 2]! * q[2]) * f + 17 * GAMER_OFFSETS[k]![i]! + 31 * uniform[8 + i]!) as V3;
}
const octave = (k: number, set: number) => 4 * (DUST_ANCHOR_OCTAVES + set * DUST_ANCHOR_SET + k);
const restOf = (rows: Float32Array, k: number, set = 0) => [0, 1, 2].map(i => rows[octave(k, set) + i]!);
const wordOf = (rows: Float32Array, k: number, set = 0) => new Uint32Array(rows.buffer)[octave(k, set) + 3]!;
/** The origin's cell: what its address leaves over its remainder. The shader only holds the cell's hash. */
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
        // Bits that a float load must not touch: no NaN, infinity or denormal.
        expect(((word >>> 23) & 255) % 255).toBeGreaterThan(0);
        rest.forEach((x, i) => { expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThanOrEqual(i ? 1 : 4); });
        for (let i = 0; i < 3; i++) {
          // f32 of a remainder of a cell or two, at any distance.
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

  test('the shader reaches the same address from every origin', () => {
    const r = lcg(2), ring = turns.maxR * (9 / 15) ** 2;
    // One origin 8 kpc out, one a hair inside a knot of the backtrace, one beyond the table's end.
    for (const set of [0, 1]) for (const [x, y, z] of [[1.7, -1.4, .01], [.6 * (ring - 1e-6), .8 * (ring - 1e-6), 0], [5.6, 4.3, .2]] as V3[]) {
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
            dust_anchor_set = ${set ? 'DUST_ANCHOR_SET' : '0u'};
            ${points.map((p, i) => `{ var scale = vt_tables[0]; scale.z *= ${(set ? DUST_CLOUD_SHEAR : 1).toFixed(6)};
              let at = dust_place(vec3f(${p.map((v, k) => (v - o[k]!).toExponential(15)).join(', ')}), scale);
              for (var k = 0u; k < 16u; k++) {
                let q = dust_eddy_frame(at.rel, at.world, at.shear.x * dust_anchor(DUST_ANCHOR_AGE + k / 4u)[k % 4u], k);
                let n = 3u * (16u * ${i}u + k); result[n] = q.x; result[n + 1u] = q.y; result[n + 2u] = q.z;
              } }`).join('\n')}
          }`;
        const q = new Float32Array(48 * points.length);
        new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, { 0: [q, table] });
        return points.map((_, i) => Array.from({ length: GAMER_K }, (_, k) => {
          const R = GAMER_ROTATIONS[k]!, c = cellOf(rows, k, o, set), e = restOf(rows, k, set), f = rows[4 * DUST_ANCHOR_FREQ + k]!, a = 3 * (16 * i + k);
          return [0, 1, 2].map(j => c[j]! + (e[j]! + (R[3 * j]! * q[a]! + R[3 * j + 1]! * q[a + 1]! + R[3 * j + 2]! * q[a + 2]!) * f));
        }));
      });
      points.forEach((p, i) => {
        for (let k = 0; k < GAMER_K; k++) {
          const want = address(p, k, set), scale = gamerFrequencies(2)[k]! / uniform[0]!;
          addresses.forEach((a, n) => {
            const step = n === 0 ? 0 : n === 1 ? 5 * PC : 320 * PC;
            // Relative f32 precision of the offset from the origin, not of the galaxy coordinate.
            const limit = 1.5e-7 + 6e-7 * scale * (step + Math.hypot(p[0] - x, p[1] - y, p[2] - z));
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
    expect(constant(field, 'DUST_ANCHOR_FREQ')).toBe(DUST_ANCHOR_FREQ);
    expect(constant(field, 'DUST_ANCHOR_AGE')).toBe(DUST_ANCHOR_AGE);
    expect(constant(field, 'DUST_ANCHOR_TURNS')).toBe(DUST_ANCHOR_TURNS);
    expect(constant(field, 'DUST_ANCHOR_SET')).toBe(DUST_ANCHOR_SET);
    expect(Number(sample.match(/const VT_CLOUD_SHEAR: f32 = ([\d.]+);/)![1])).toBe(DUST_CLOUD_SHEAR);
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
    // A thousandth of a parsec moves the finest octave's address by a tenth of its cell, exactly; past the
    // backtrace table's end the flow frame is a fixed rotation, so the length is the step itself.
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
