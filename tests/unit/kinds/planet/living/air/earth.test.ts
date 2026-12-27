// The colours of the old weather in the picture: its ten bands through the engine's cones, beside the weights by which the old program made red, green and blue (export_air.py).
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import text from '../../../../../../src/kinds/planet/living/air/earth.wgsl?raw';
import field from '../../../../../../src/kinds/weather/march/field.wgsl?raw';
import { grains } from '../../../../../../src/makers/land/cloud-ground/index';
import { sharesOf, seenBy } from '../../../../../../src/kinds/planet/living/air/earth';
import { CONE_XYZ, EYE_BANDS, EYE_WAVELENGTHS_UM, NATIVE_CURVES } from '../../../../../../src/makers/galaxy/physics/cones';
import { BANDS_UM } from '../../../../../../src/kinds/weather/march/sky';

const f = (() => { const b = readFileSync(new URL('../../../../../../src/kinds/weather/worlds/earth-air.bin', import.meta.url)); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); })();
const [nl, nr, nat, nax, nc, nth] = [...f.slice(0, 6)] as [number, number, number, number, number, number], o = 7 + nr + nat + nax + nth, stride = 2 + 3 * (nr - 1) + nc * (nr - 1) + nr * nat + nr * nax * 3 + nax + nc * nth;
const old = [0, 1, 2].map(k => { const w = Array.from({ length: nl }, (_, l) => f[o + 4 * nl + l * stride]! * f[o + nl + 3 * l + k]!), all = w.reduce((a, b) => a + b, 0); return w.map(x => x / all); });
const eye = { channels: EYE_WAVELENGTHS_UM.map((um): [number, number][] => [[um, 1]]), z: 0 }, shares = sharesOf(eye);
/** Red, green and blue of a spectrum over the star's, white being 1, from what each cone sees. */
function screen(spectrum: readonly number[]): number[] {
  const star = EYE_BANDS.map(id => { const { um, t, lnNorm } = NATIVE_CURVES[id]!; return um.slice(1).reduce((s, u, k) => { const m = 0.5 * (u + um[k]!); return s + 0.5 * (t[k]! + t[k + 1]!) * Math.log(u / um[k]!) / lnNorm / (m ** 3 * Math.expm1(14387.769 / (m * 5772))); }, 0); });
  const rgb = (lms: number[]) => { const [x, y, z] = CONE_XYZ.map(r => r.reduce((s, v, i) => s + v * lms[i]! * star[i]!, 0)) as [number, number, number]; return [3.2406 * x - 1.5372 * y - 0.4986 * z, -0.9689 * x + 1.8758 * y + 0.0415 * z, 0.0557 * x - 0.204 * y + 1.057 * z]; };
  const white = rgb([1, 1, 1]); return rgb(shares.map(s => s.reduce((a, w, l) => a + w * spectrum[l]!, 0))).map((v, k) => v / white[k]!);
}
const lit = (depth: number) => BANDS_UM.map(um => 1 - Math.exp(-depth * (0.55 / um) ** 4)), passed = (depth: number) => BANDS_UM.map(um => Math.exp(-depth * (0.55 / um) ** 4));
it('shows air light and evening light as the old program did', () => {
  for (const [name, s] of [['thin air', lit(0.1)], ['much air', lit(0.6)], ['low sun', passed(0.5)], ['evening', passed(1.2)]] as const) {
    const was = old.map(w => w.reduce((a, x, l) => a + x * s[l]!, 0)), now = screen(s);
    was.forEach((x, k) => expect(Math.abs(now[k]! - x), `${name} ${'RGB'[k]}`).toBeLessThan(0.01));
  }
});
it('keeps white white, and other bands to their own wavelengths', () => {
  for (const s of shares) expect(s.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10); expect(seenBy(eye)).toBe(true);
  expect(sharesOf({ channels: [[[0.7, 1]], [[0.55, 1]], [[0.45, 1]]], z: 0 })[0]![9]).toBeCloseTo(1, 10);
});
it('has the grain of the old ground and sea at the same places', () => {
  const take = (from: string, name: string) => { const i = from.indexOf(`fn ${name}(`), one = from.indexOf('\n', i), line = from.slice(i, one); return line.trimEnd().endsWith('}') ? line : from.slice(i, from.indexOf('\n}', i) + 2); };
  // The hash is that of the clouds' field, which has been held to the old program on the chip. The interpreter here loses the top bit of whole numbers: it gets the same hash in halves of 16 bits.
  expect(take(text, 'old_hash').replace('old_hash', 'hash')).toBe(take(field, 'hash'));
  const halves = `fn mul(a: vec2u, b: vec2u) -> vec2u { let lo = a.x * b.x; let hi = (lo >> 16u) + ((a.y * b.x) & 65535u) + ((a.x * b.y) & 65535u); return vec2u(lo & 65535u, hi & 65535u); }
fn both(a: vec2u, b: vec2u) -> vec2u { return vec2u(a.x ^ b.x, a.y ^ b.y); }
fn down(a: vec2u, n: u32) -> vec2u { return vec2u((a.x >> n) | ((a.y << (16u - n)) & 65535u), a.y >> n); }
fn part(x: i32) -> vec2u { var hi = floor(f32(x) / 65536.0); let lo = f32(x) - hi * 65536.0; if (hi < 0.0) { hi += 65536.0; } return vec2u(u32(lo), u32(hi)); }
fn hashed(x: i32, y: i32, z: i32, s: u32) -> vec2u { var h = both(both(mul(part(x), vec2u(0xb343u, 0x8da6u)), mul(part(y), vec2u(0x3841u, 0xd816u))), both(mul(part(z), vec2u(0xb31fu, 0xcb1au)), mul(vec2u(s & 65535u, s >> 16u), vec2u(0x79b9u, 0x9e37u)))); h = both(h, down(h, 15u)); h = mul(h, vec2u(0x3c6du, 0x2c1bu)); h = both(h, down(h, 12u)); h = mul(h, vec2u(0x2d39u, 0x297au)); return both(h, down(h, 15u)); }`;
  const corner = take(text, 'old_corner').replace('let w = old_hash(', 'let u = hashed(').replace('let g = vec3f(vec3u(w & 1023u, (w >> 10u) & 1023u, (w >> 20u) & 1023u))', 'let g = vec3f(vec3u(u.x & 1023u, (u.x >> 10u) | ((u.y & 15u) << 6u), (u.y >> 4u) & 1023u))'); expect(corner).toContain('hashed('); expect(corner).toContain('u.y >> 4u');
  const R = 6371, at: [number, number, number][] = Array.from({ length: 40 }, (_, i) => { const a = i * 2.4, z = 0.95 - i * 0.047, r = Math.sqrt(1 - z * z); return [r * Math.cos(a), r * Math.sin(a), z]; }), out = new Float32Array(80), given = new Float32Array(at.flatMap(d => [...d.map(x => x * R), 0]));
  new WgslExec(new WgslParser().parse(`${halves}\n${corner}\n${take(text, 'old_noise')}\n${take(text, 'old_grain')}
@group(0) @binding(0) var<storage, read> given: array<vec4f>; @group(0) @binding(1) var<storage, read_write> out: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let q = given[id.x].xyz; out[id.x * 2u] = old_grain(q, 60.0, 0.05, 2.0, 0.55, 301u); out[id.x * 2u + 1u] = old_grain(q, 9.0, 0.05, 2.0, 0.4, 311u); }`)).dispatchWorkgroups('main', [40, 1, 1], { 0: { 0: given, 1: out } });
  let far = 0, size = 0; at.forEach((d, i) => grains(d, R, 2).forEach((x, k) => { far = Math.max(far, Math.abs(out[2 * i + k]! - x)); size = Math.max(size, Math.abs(x)); })); expect(size).toBeGreaterThan(0.5); expect(far).toBeLessThan(0.02);
}, 60000);
