// The camera origin in the noise and the octree (docs/nested-frames.md).
// The WGSL interpreter works in doubles, so this checks the algebra and the
// anchor rows; tests/noise-origin.spec.ts holds the same on a GPU in f32.
import { describe, expect, test } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import field from '../../src/shaders/photometric/dust-field.wgsl?raw';
import { SAMPLE_WGSL as sample } from '../../src/photometric/volume/sample-wgsl';
import traverse from '../../src/shaders/photometric/volume/vt-traverse.wgsl?raw';
import { DUST_ANCHOR_FREQ, DUST_ANCHOR_OCTAVES, DUST_ANCHOR_ROWS, DUST_ANCHOR_SET, DUST_ANCHOR_TURN, DUST_CLOUD_SHEAR, dustAnchor, type TurnTable } from '../../src/photometric/physics/dust/anchor';
import { defaultDustFieldParams, dustFieldUniform, dustFrame } from '../../src/photometric/physics/dust/field';
import { LUT_SLICES, GAMER_K, GAMER_OFFSETS, GAMER_DEFAULTS, GAMER_ROTATIONS, gamerCellHash, gamerFrequencies, gamerNoise, gamerSum, type Drawn } from '../../src/photometric/physics/dust/gamer';
import { VT_ANCHOR_ROWS, VT_SYSTEM_FLOATS, VT_SYSTEM_ROWS, VtSysRow, VtSysRows, VtSystemFloat } from '../../src/photometric/volume/layout';
import { CELL_BIAS, originIn, placedFrame, splitCell, systemAnchor, VT_ANCHOR_LEVEL, viewSystems } from '../../src/photometric/volume/origin';
import { sceneFrame } from '../../src/photometric/scene/frames';
import { VtTree } from '../../src/photometric/volume/tree';
import { cameraFrame, defaultCamera, type CameraState } from '../../src/core/camera';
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
          ${VtSysRows.wgsl()}
          var<private> vt_sys_row: u32 = 0u;
          var<private> u_dust_field: DustFieldParams;
          fn dust_mid(mid: f32) -> f32 { return mid; }
fn dust_rise() -> f32 { return 0.0; }
fn dust_tile(uvw: vec3f, lod: f32) -> vec4f { return vec4f(0.0); }
          ${shear}
          @compute @workgroup_size(1) fn main() {
            dust_anchor_set = ${set ? 'DUST_ANCHOR_SET' : '0u'};
            ${points.map((p, i) => `{ var scale = vt_tables[0]; scale.z *= ${(set ? DUST_CLOUD_SHEAR : 1).toFixed(6)};
              let at = dust_place(vec3f(${p.map((v, k) => (v - o[k]!).toExponential(15)).join(', ')}), scale);
              for (var k = 0u; k < 16u; k++) { let n = 3u * (16u * ${i}u + k); result[n] = at.q.x; result[n + 1u] = at.q.y; result[n + 2u] = at.q.z; } }`).join('\n')}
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

  test('read from the camera is the plain field at the same place, from every origin, in both patterns, gathered gas too', () => {
    // The interpreter cannot wrap u32 products, so the noise itself comes from its twin: a first run writes down the
    // addresses the shader asks for, a second gets their values back in the same order.
    const PARTS = [1, DUST_CLOUD_SHEAR], place: V3 = [1.7, -1.4, .01], far = 6 * PC, r = lcg(3);
    const shear = (part: number) => (radius: number): [number, number] => {
      const u = Math.min(15, 15 * Math.sqrt(radius / turns.maxR)), i = Math.min(14, Math.floor(u)), step = knots[i + 1]! - knots[i]!;
      return [part * turns.winding * (knots[i]! + step * (u - i)), part * .5 * u * Math.abs(step)];
    };
    const P = { ...params, topPeriod: uniform[0]!, ratio: uniform[1]!, shear: uniform[2]!, vertical: uniform[3]! };
    const cases = Array.from({ length: 12 }, (_, i) => ({ set: i & 1, fp: [3e-6, 3e-4, 4e-3, 1.5e-5][(i >> 1) & 3]!, inner: i % 3 === 2 ? 20 * PC : 0, stretch: i % 3 !== 2 ? 1 : i & 1 ? .7 : 1.6,
      depth: i % 5 === 1 ? 8 * PC : 0, born: place.map(v => v + (r() - .5) * far * 8) as V3, at: place.map(v => v + (r() - .5) * far) as V3 }));
    // Seen from the gas's own place the second band would just be gone; drawn in from a smaller one it is not.
    const edge = cases[11]!; edge.inner = 1e-3 * PC;
    edge.fp = .6 / dustFrame({ ...P, shear: P.shear * PARTS[1]! }, edge.born, shear(1)).stretch / (gamerFrequencies(P.ratio)[4]! / P.topPeriod);
    for (const step of [[0, 0, 0], [2.5 * PC, -4 * PC, PC], [-300 * PC, 80 * PC, -20 * PC]]) {
      const o = place.map((v, i) => v + step[i]!) as V3, table = new Float32Array(4 * VT_SYSTEM_ROWS);
      table.set(uniform); table.set(knots, 4 * VtSysRow.shear); table.set([turns.winding, turns.maxR, KPC, 1], 4 * VtSysRow.misc);
      const rows = systemAnchor(table, o), bits = new Uint32Array(rows.buffer);
      new Uint32Array(table.buffer).set(bits, 4 * VtSysRow.anchor);
      const cells = new Map<string, number[]>([0, 1].flatMap(set => Array.from({ length: GAMER_K }, (_, k) => [`${set},${k}`, cellOf(rows, k, o, set)] as const)));
      const vec = (p: V3) => `vec3f(${p.map((v, k) => (v - o[k]!).toExponential(15)).join(', ')})`;
      const code = `${field.replace(/^\/\/\s*#import.*$/gm, '').replace(/fn gamer_noise\([\s\S]*?\n\}\n/, `fn gamer_noise(at: u32, p: vec3f) -> f32 {
          asked[4u * count] = f32(octave); asked[4u * count + 1u] = p.x; asked[4u * count + 2u] = p.y; asked[4u * count + 3u] = p.z;
          count += 1u; return given[count - 1u]; }\n`)
        // The interpreter lays a struct's bools over its first field.
        .replace(/has_(fine|coarse): bool/g, 'has_$1: u32').replace('resolved.x, resolved.y, first)', 'u32(resolved.x), u32(resolved.y), first)').replace(/!r\.has_fine/, 'r.has_fine == 0u').replace(/, r\.has_coarse\)/, ', r.has_coarse > 0u)')
        .replace('fn dust_octave(k: u32, dp: vec3f) -> f32 {', 'fn dust_octave(k: u32, dp: vec3f) -> f32 {\n  octave = k;')}
        @group(0) @binding(0) var<storage, read_write> result: array<f32>;
        @group(0) @binding(1) var<storage, read> vt_tables: array<vec4f>;
        @group(0) @binding(2) var<storage, read_write> asked: array<f32>;
        @group(0) @binding(3) var<storage, read> given: array<f32>;
        ${VtSysRows.wgsl()}
        var<private> vt_sys_row: u32 = 0u;
        var<private> count: u32 = 0u;
        var<private> octave: u32 = 0u;
        var<private> u_dust_field: DustFieldParams;
        fn dust_mid(mid: f32) -> f32 { return mid; }
fn dust_rise() -> f32 { return 0.0; }
fn dust_tile(uvw: vec3f, lod: f32) -> vec4f { return vec4f(uvw.x + 2.0 * uvw.y + 0.5 * uvw.z, 0.0, 0.0, 0.0); }
        ${sample.match(/fn dust_anchor[\s\S]*?\n\}\n(?=\n)/)![0]}
        @compute @workgroup_size(1) fn main() {
          ${cases.map((c, i) => `{ dust_anchor_set = ${c.set}u * DUST_ANCHOR_SET; u_dust_field.scale = vt_tables[0]; u_dust_field.scale.z *= ${PARTS[c.set]}; u_dust_field.shape = vt_tables[1];
            for (var b = 0u; b < 4u; b++) { u_dust_field.amp[b] = vt_tables[3u + b]; } u_dust_field.gamer = vt_tables[7];
            let p = dust_place(${vec(c.born)}, u_dust_field.scale); let here = GamerHere(dust_place(${vec(c.at)}, u_dust_field.scale).q.xyz, ${c.inner.toExponential(15)}, ${c.stretch.toFixed(1)}); gamer_depth = ${c.depth.toExponential(15)};
            for (var b = 0u; b < 4u; b++) { let z = gamer_band(p, vec2f(${c.fp}), b, here).fine; let n = ${12 * i}u + 2u * b; result[n] = z.x; result[n + 1u] = z.y; }
            count = ${128 * i + 64}u; let pair = dust_pair_drawn(${vec(c.born)}, vec2f(${c.fp}, ${2 * c.fp}), ${vec(c.at)}, ${c.inner.toExponential(15)}, ${c.stretch.toFixed(1)});
            result[${12 * i + 8}] = pair.x; result[${12 * i + 9}] = pair.y; count = ${128 * (i + 1)}u; }`).join('\n')}
        }`;
      const run = (given: Float32Array) => {
        const result = new Float32Array(12 * cases.length), asked = new Float32Array(4 * 128 * cases.length).fill(NaN);
        new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, { 0: [result, table, asked, given] });
        return { result, asked };
      };
      const { asked } = run(new Float32Array(128 * cases.length)), given = Float32Array.from({ length: 128 * cases.length }, (_, i) => {
        const [k, x, y, z] = asked.subarray(4 * i, 4 * i + 4) as unknown as [number, number, number, number];
        if (Number.isNaN(k)) return 0;
        const c = cells.get(`${cases[i >> 7]!.set},${k}`)!;
        return gamerNoise(c[0]! + x, c[1]! + y, c[2]! + z);
      });
      const { result } = run(given);
      cases.forEach((c, i) => {
        const drawn: Drawn | undefined = c.inner ? { at: c.at, inner: c.inner, stretch: c.stretch } : undefined, sums = (fp: number) => gamerSum({ ...P, depth: c.depth }, GAMER_DEFAULTS, c.born, fp, shear(PARTS[c.set]!), drawn);
        // The stand-in table (dust_tile above) at the shader's texel coordinates.
        const whole = (fp: number) => Math.exp(sums(fp).reduce((t, { zr, su }, b) => t + (su >= 1 ? 0 : Math.min(1 - .5 / 64, Math.max(.5 / 64, Math.sqrt(Math.min(zr, 8) / 8))) + 2 * (su * 63 + .5) / 64 + .5 * (b + .5) / LUT_SLICES), 0));
        [c.fp, 2 * c.fp].forEach((fp, j) => expect(result[12 * i + 8 + j]! / whole(fp), `case ${i} whole ${j}`).toBeCloseTo(1, 2));
        sums(c.fp).forEach((want, b) => {
          expect(Math.abs(result[12 * i + 2 * b]! - want.zr), `case ${i} band ${b}`).toBeLessThan(2e-3);
          expect(Math.abs(result[12 * i + 2 * b + 1]! - want.su), `case ${i} band ${b}`).toBeLessThan(1e-3);
        });
      });
    }
  });

  test('the law is that of the chosen one-sum noise', () => {
    // Printed by gamerSum of exp/full-spectrum-field-b 038d9c25d: (size of the sum, rms of the rest) of each band.
    const P = { ...params };
    const known = [[[1.7, -1.4, .01], 1e-6, [[.844803, 0], [1.884439, 0], [.428919, 0], [.03787, .147522]]],
      [[.3, .9, -.02], 2e-4, [[1.708004, 0], [.845725, .10629], [0, 1], [0, 1]]], [[-2.1, .4, .004], 4e-3, [[1.382819, .144276], [0, 1], [0, 1], [0, 1]]]] as const;
    for (const [p, fp, bands] of known) gamerSum(P, GAMER_DEFAULTS, p, fp).forEach((b, k) => {
      expect(b.zr).toBeCloseTo(bands[k]![0], 5);
      expect(b.su).toBeCloseTo(bands[k]![1], 5);
    });
  });

  test('the layouts agree with the shaders', () => {
    const constant = (src: string, name: string) => Number(src.match(new RegExp(`const ${name}: [ui]32 = (0x[0-9a-f]+|\\d+)`))![1]);
    expect(constant(field, 'DUST_ANCHOR_ROWS')).toBe(DUST_ANCHOR_ROWS);
    expect(constant(field, 'DUST_ANCHOR_OCTAVES')).toBe(DUST_ANCHOR_OCTAVES);
    expect(constant(field, 'DUST_ANCHOR_FREQ')).toBe(DUST_ANCHOR_FREQ);
    expect(constant(field, 'DUST_ANCHOR_TURN')).toBe(DUST_ANCHOR_TURN);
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
