// Night vision (src/senses/night.ts): how many electrons a dark place frees, how the gain sets itself, and that its noise is chance of the right kind and the same for the same picture.
import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import shader from '../../../src/shaders/photometric/night.wgsl?raw';
import { EYES, LAMP, NIGHT_BYTES, electrons, nightObs, nightRow, pictureAt, shrinkOf } from '../../../src/senses/night';
import { makeDefaultObs } from '../../../src/session/defaults';
import fields from '../../../src/photometric/export.ts?raw';
import { channelBands, channelWidths, resolveBandWavelengthsUm } from '../../../src/photometric/spectra';
import { lineIn } from '../../../src/engine/surface/lamps';
import { SECOND } from '../../../src/universe/clock';

const W = 1056, H = 704, FOCAL = H / 2 / Math.tan(20 * Math.PI / 180), OMEGA = (648000 / Math.PI / FOCAL) ** 2;
const fn = (name: string) => { const i = shader.indexOf(`fn ${name}(`); return shader.slice(i, shader.indexOf('\n}', i) + 2); }, line = (name: string) => /.*/.exec(shader.slice(shader.indexOf(`fn ${name}(`)))![0];
const night = shader.slice(shader.indexOf('struct Night'), shader.indexOf('\n}', shader.indexOf('struct Night')) + 2);

describe('night vision', () => {
  it('is off unless asked for, and then sees by its own three filters', () => {
    const o = makeDefaultObs(); expect(o.sense).toBeUndefined(); expect(nightObs(o)).toBe(o); expect(fields).toContain("'senseLegend', 'night'");
    const seen = nightObs({ ...o, sense: 'night' as const, look: 'eye' as never, filmDevice: 'portra' as never }); expect(seen.look).toBeUndefined(); expect(seen.filmDevice).toBeUndefined(); expect(seen.night).toBeUndefined();
    resolveBandWavelengthsUm(seen).forEach((um, c) => { const [a, b] = EYES.goggles.um[c]!; expect(um).toBeGreaterThan(a); expect(um).toBeLessThan(b); });
    // The filters meet without a gap, 500 to 900 nm and 400 to 1000.
    for (const [e, a, b] of [[EYES.goggles, .5, .9], [EYES.camcorder, .4, 1]] as const) { expect(e.um[2]![0]).toBe(a); expect(e.um[0]![1]).toBe(b); expect(e.um[0]![0]).toBe(e.um[1]![1]); expect(e.um[1]![0]).toBe(e.um[2]![1]); }
  });
  it('has a lamp that only it sees, in the longest of its filters', () => {
    const o = { ...makeDefaultObs(), sense: 'night' as const, torch: { lumens: 300, degrees: 20, kelvin: 5000 } }; expect(nightObs(o).torch).toEqual(o.torch);
    for (const kind of ['goggles', 'camcorder'] as const) { const seen = nightObs({ ...o, night: { kind, lamp: true as const } }); expect(seen.torch).toEqual(LAMP); expect(EYES[kind].um.map(([a, b]) => LAMP.um > a && LAMP.um < b)).toEqual([true, false, false]);
      const bands = { channels: channelBands(seen), z: 0, widths: channelWidths(seen) }; expect([0, 1, 2].map(c => lineIn(bands, c, LAMP.um) > 0), kind).toEqual([true, false, false]); }
  });
  it('counts single electrons under the stars', () => {
    // A sky of 21.5 mag/arcsec2 in every filter: a few in a picture for each element of the tube, as goggles sparkle by starlight.
    const sky = 10 ** (.4 * (22.5 - 21.5)) * OMEGA, n = electrons('goggles', W, H, FOCAL).reduce((a, x) => a + x * sky, 0); expect(n).toBeGreaterThan(.3); expect(n).toBeLessThan(30);
    // A lens twice as long is twice as wide: a patch of sky frees as many on each element, though it covers a quarter of it.
    const far = electrons('goggles', W, H, 2 * FOCAL); electrons('goggles', W, H, FOCAL).forEach((x, c) => expect(far[c]! / x).toBeCloseTo(4, 6));
  });
  it('numbers its pictures by the clock', () => {
    expect(pictureAt('goggles', 0n)).toBe(0); expect(pictureAt('goggles', SECOND * 2n)).toBe(60); expect(pictureAt('camcorder', SECOND + SECOND / 4n)).toBe(10); expect(pictureAt('goggles', SECOND * (1n << 60n))).toBeLessThan(2 ** 32);
  });
  const row = (o = {}) => nightRow(o, W, H, FOCAL, OMEGA, false, false, SECOND);
  it('lays its settings out as the shader reads them', () => {
    const made = new WgslParser().parse(`${night}\n@group(0) @binding(0) var<uniform> night: Night; @group(0) @binding(1) var<storage, read_write> out: array<f32>;
      @compute @workgroup_size(1) fn main() { out[0] = night.shrink; out[1] = night.read; out[2] = night.field.z; out[3] = night.most; out[4] = f32(night.picture); out[5] = night.cell; out[6] = night.halo; out[7] = night.camcorder; out[8] = night.arcsec2; out[9] = night.stop; out[10] = night.key; out[11] = night.tint.y; }`);
    for (const [o, kind] of [[{}, 'goggles'], [{ night: { kind: 'camcorder' as const } }, 'camcorder']] as const) { const r = row(o), out = new Float32Array(12), e = EYES[kind]; expect(r.byteLength).toBe(NIGHT_BYTES); new WgslExec(made).dispatchWorkgroups('main', 1, { 0: { 0: r, 1: out } });
      [shrinkOf(kind, W, H), e.read, kind === 'goggles' ? .56 * H : W / 2, e.most, e.rate, 1, e.halo, Number(kind === 'camcorder'), OMEGA, .5, e.key, 1].forEach((v, i) => expect(out[i]! / (v || 1), String(i)).toBeCloseTo(v ? 1 : 0, 5)); }
  });
  /** `chance` of the shader, in whole numbers of 32 bits, which the interpreter does not multiply exactly. */
  const chance = (x: number, y: number, n: number) => { const m = Math.imul, v = [x, y, n].map(a => m(a, 1664525) + 1013904223 | 0) as [number, number, number], turn = () => { v[0] = v[0] + m(v[1], v[2]) | 0; v[1] = v[1] + m(v[2], v[0]) | 0; v[2] = v[2] + m(v[0], v[1]) | 0; };
    turn(); v.forEach((a, i) => { v[i] = a ^ a >>> 16; }); turn(); return [v[0], v[1]].map(a => ((a >>> 8) + .5) / 2 ** 24); };
  it('throws dice as light does, and others for each picture', () => {
    expect(shader).toContain('v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;\n  v ^= v >> vec3u(16u);\n  v.x += v.y * v.z;');
    const N = 4096, u = (n: number) => Array.from({ length: N }, (_, i) => chance(i % 64, i >> 6, n)), first = u(7), next = u(8);
    for (const k of [0, 1]) { const m = first.reduce((a, x) => a + x[k]!, 0) / N; expect(Math.abs(m - .5)).toBeLessThan(.02); const tie = first.reduce((a, x, i) => a + (x[k]! - .5) * (next[i]![k]! - .5), 0) / N * 12; expect(Math.abs(tie)).toBeLessThan(.08); }
    const made = new WgslParser().parse(`${line('bell')}\n${fn('counted')}\n@group(0) @binding(0) var<storage, read> u: array<f32>; @group(0) @binding(1) var<storage, read_write> out: array<f32>;
      @compute @workgroup_size(1) fn main(@builtin(global_invocation_id) g: vec3<u32>) { let i = g.x; out[i] = counted(u[0], vec2f(u[1u + 2u * i], u[2u + 2u * i])); }`);
    for (const mean of [0, .2, 3, 80]) { const out = new Float32Array(N); new WgslExec(made).dispatchWorkgroups('main', [N, 1, 1], { 0: { 0: new Float32Array([mean, ...first.flat()]), 1: out } }); const x = [...out], m = x.reduce((a, b) => a + b, 0) / N, v = x.reduce((a, b) => a + (b - m) ** 2, 0) / N;
      expect(Math.abs(m - mean)).toBeLessThanOrEqual(5 * Math.sqrt(mean / N)); expect(Math.abs(v - mean)).toBeLessThanOrEqual(.15 * mean); expect(x.every(k => k >= 0 && Number.isInteger(k))).toBe(true); }
  }, 60000);
  it('sets its gain by itself, up to a limit, and lets a lamp dim the rest without putting it out', () => {
    const made = new WgslParser().parse(`${night}\n@group(0) @binding(0) var<uniform> night: Night; @group(0) @binding(2) var<storage, read> metered: array<f32>; @group(0) @binding(3) var<storage, read_write> out: array<f32>;
      ${line('shown')}\n${fn('gain_now')}\n@compute @workgroup_size(1) fn main() { out[0] = gain_now(); }`);
    const gain = (bins: Record<number, number>) => { const m = new Float32Array(152), out = new Float32Array(1); m[6] = m[14] = 1; for (const [i, n] of Object.entries(bins)) m[80 + Number(i)] = n; new WgslExec(made).dispatchWorkgroups('main', 1, { 0: { 0: row(), 2: m, 3: out } }); return out[0]!; };
    expect(gain({ 0: 1000 })).toBeCloseTo(EYES.goggles.most, 5); expect(gain({ 10: 1000 })).toBeCloseTo(EYES.goggles.most, 5);
    const day = gain({ 45: 1000 }), dusk = gain({ 41: 1000 }); expect(day).toBeLessThan(EYES.goggles.most / 10); expect(dusk / day).toBeCloseTo(4, 1);
    // A lamp in a hundredth of the picture, half a million times as bright.
    const plain = gain({ 33: 1000 }), lamp = gain({ 33: 990, 63: 10 }); expect(lamp).toBeLessThan(plain); expect(lamp).toBeGreaterThan(plain / 2);
  });
});
