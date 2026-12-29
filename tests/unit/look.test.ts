import { describe, expect, it } from 'vitest';
import { inflateSync } from 'node:zlib';
// @ts-expect-error tools are plain scripts
import { begins, instrument, told, WIDE } from '../../tools/debug/probe.mjs';
// @ts-expect-error tools are plain scripts
import { count, holes, place, png, spot, texels, unpacked, variable, walk } from '../../tools/debug/read.mjs';
// @ts-expect-error tools are plain scripts
import { read, used } from '../../tools/debug/wgsl.mjs';

const CODE = `// var<uniform> not: this;
struct Lamp { colour: vec3f, power: f32, at: vec2f }
@group(0) @binding(0) var<storage, read> lamps: array<Lamp>;
@group(0) @binding(1) var<storage, read_write> out_: array<vec4f>;
@group(1) @binding(0) var sky: texture_storage_2d<rgba16float, write>;
fn dead() -> f32 { return lamps[0].power; }
fn h(p: vec2f) -> f32 { var s = 0.; for (var i = 0; i < 4; i++) { s += length(p); if (s > 9.) { return s; } } return s; }
@compute @workgroup_size(8, 8) fn one(@builtin(global_invocation_id) id: vec3u) { let p = vec2f(id.xy); out_[id.x] = vec4f(h(p)); }
@compute @workgroup_size(8, 8) fn two() { textureStore(sky, vec2u(0), vec4f(dead())); }`;

describe('what a shader text says of itself', () => {
  const r = read(CODE);
  it('each entry point touches only its own bindings, and how', () => {
    expect(used(r, 'one').map((b: { name: string; how: string }) => [b.name, b.how])).toEqual([['out_', 'read_write']]);
    expect(used(r, 'two').map((b: { name: string; how: string }) => [b.name, b.how])).toEqual([['lamps', 'read'], ['sky', 'write']]);
  });
  it('a buffer is read by its struct', () => {
    const { leaves } = variable(CODE, 0, 0), got: unknown[] = [];
    walk(new Uint8Array(new Float32Array([1, 2, 3, 4, 5, 6, 0, 0, 7, 8, 9, 10, 11, 12, 0, 0]).buffer), leaves, (p: string, v: number, _: string, i: number) => { got.push(`${i} ${p} ${v}`); });
    expect(got).toEqual(['0 colour.x 1', '0 colour.y 2', '0 colour.z 3', '0 power 4', '0 at.x 5', '0 at.y 6', '1 colour.x 7', '1 colour.y 8', '1 colour.z 9', '1 power 10', '1 at.x 11', '1 at.y 12']);
  });
});

describe('texels', () => {
  const part = (w: number, h: number, row: number) => ({ w, h, d: 1, row, from: 0 });
  it('half floats, with what is no number', () => {
    const b = new Uint16Array(256); b.set([0x3c00, 0xc000, 0x7e00, 0x7c00, 0x0001, 0, 0x3800, 0x7bff]); b[128] = 0x4200;
    const v = texels(new Uint8Array(b.buffer), 'rgba16float', part(2, 2, 256)).v;
    expect([...v.slice(0, 8)]).toEqual([1, -2, NaN, Infinity, Math.fround(2 ** -24), 0, .5, 65504]); expect(v[8]).toBe(3);
  });
  it('bytes in the order of the shader', () => { const b = new Uint8Array(256); b.set([255, 0, 51, 255]); expect([...texels(b, 'bgra8unorm', part(1, 1, 256)).v].map(x => +x.toFixed(3))).toEqual([.2, 0, 1, 1]); });
  it('small floats', () => { const b = new Uint32Array(64); b[0] = (15 << 6 | (16 << 6 | 32) << 11 | (14 << 5) << 22) >>> 0; expect([...texels(new Uint8Array(b.buffer), 'rg11b10ufloat', part(1, 1, 256)).v]).toEqual([1, 3, .5]); });
  it('light packed as packed-light.wgsl packs it', () => {
    // pack_light by hand: the exponent e of the brightest band, 9 and 8 bits of mantissa.
    const pack = (r: number, g: number, b: number) => { const e = Math.floor(Math.log2(Math.max(r, g, b))) + 1, s = 2 ** (8 - e), q = [r * s, 2 * g * s, b * s].map(x => Math.floor(x + .5)); return ((e + 50) << 24 | q[0]! << 16 | (q[1]! & 255) << 8 | q[2]! | q[1]! >> 8 << 31) >>> 0; };
    const v = unpacked(new Uint32Array([pack(3, 5, 1), 0x01000000]), 2, 1).v; [3, 5, 1].forEach((x, i) => expect(v[i]! / x).toBeCloseTo(1, 1)); expect([...v.slice(3)]).toEqual([0, 0, 0]);
  });
});

describe('faults', () => {
  const w = 96, h = 64, v = new Float32Array(4 * w * h).fill(1); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (Math.hypot(x - 40, y - 30) < 4) v.fill(0, 4 * (y * w + x), 4 * (y * w + x) + 3);
  const img = { w, h, c: 4, v };
  it('a hole is found', () => { const l = holes(img); expect(l).toHaveLength(1); expect([l[0].x, l[0].y, l[0].w, l[0].h]).toEqual([37, 27, 7, 7]); });
  it('a place beside its ring', () => { const p = place(img, 40.5 / w, 30.5 / h, .15); expect([p.here[0], p.around[0]]).toEqual([0, 1]); });
  it('the width of a star', () => {
    const v = new Float32Array(41 * 41).map((_, i) => 1 + 10 * Math.exp(-((i % 41 - 20) ** 2 / 8 + (Math.floor(i / 41) - 21) ** 2 / 2))), o = spot({ w: 41, h: 41, c: 1, v }, .5, .5, 12);
    expect([o.x, o.y]).toEqual([20, 21]); expect(o.half[0]).toBeCloseTo(4.71, 0); expect(o.half[1]).toBeCloseTo(2.355, 0);
  });
  it('counts', () => { expect(count(new Float32Array([0, -1, NaN, Infinity]))).toMatchObject({ nan: 1, inf: 1, zero: 1, below: 1, first: 2 }); });
  it('a png that holds its bytes', () => { const f = png(new Uint8Array([1, 2, 3, 4, 5, 6]), 2, 1), at = f.indexOf('IDAT'); expect([...inflateSync(f.subarray(at + 4, at + 4 + f.readUInt32BE(at - 4)))]).toEqual([0, 1, 2, 3, 4, 5, 6]); });
});

describe('the probe', () => {
  const p = instrument(CODE, { stage: 'compute', entry: 'one', at: [10, 3], groups: [4, 4, 1], trace: ['*'], group: 0 });
  it('sends one workgroup that believes it is the right one', () => { expect(p.one).toEqual([1, 0, 0]); expect(p.code()).toContain('let id = dbg_in_id+vec3u(8u,0u,0u)'); });
  it('keeps the lines and drops what is not reached', () => { const l = p.code().split('\n'); expect(l[5].trim()).toBe(''); expect(l[7]).toContain('fn one'); });
  it('learns a type from the compiler, and gives up what has no number', () => {
    const s = p.sites.find((x: { name: string }) => x.name === 's'); expect(s.type).toBe('f32');
    expect(p.learn({ message: "type mismatch for argument 2 in call to 'dbg_f32', expected 'f32', got 'vec3<f32>'", text: `dbg_f32(0u, p); dbg_f32(${s.id}u, s` })).toBe(true); expect(s.type).toBe('vec3<f32>');
    expect(p.learn({ message: "type mismatch for argument 2 in call to 'dbg_f32', expected 'f32', got 'Lamp'", text: `dbg_f32(${s.id}u, s)` })).toBe(true); expect(s.gone).toBe(true);
  });
  it('reads its rows, and where a fault begins', () => {
    const w = new Uint32Array(1 + 2 * WIDE); w.set([2, 0, 2, 5, 6]); new Float32Array(w.buffer).set([10, 3], 5); w.set([1, 1, 5, 6], 1 + WIDE);
    const t = told(w, p.sites); expect(t).toMatchObject({ all: 2, rows: [{ name: 'p', at: [5, 6], values: [10, 3] }, {}] }); expect(begins(t.rows)).toMatchObject([{ name: 'p', pixels: 1 }]);
  });
});
