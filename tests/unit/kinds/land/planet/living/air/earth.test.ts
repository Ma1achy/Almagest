// The colours of the old weather in the picture: its ten bands through the engine's cones, beside the weights by which the old program made red, green and blue (export_air.py).
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import config from '../../../../../../../src/engine/render/volume/clouds/config.wgsl?raw';
import lattice from '../../../../../../../src/core/random/lattice.wgsl?raw';
import { runNative } from '../../../../../helpers/native';
import { grains } from '../../../../../../../src/makers/land/terrain/cloud-ground/index';
import { sharesOf, seenBy } from '../../../../../../../src/kinds/land/planet/living/air/earth';
import { CONE_XYZ, EYE_BANDS, EYE_WAVELENGTHS_UM, NATIVE_CURVES } from '../../../../../../../src/core/physics/light/filters/cones';
import { BANDS_UM } from '../../../../../../../src/engine/render/worlds/weather-files';

const f = (() => { const b = readFileSync(new URL('../../../../../../../src/kinds/land/weather/worlds/earth-air.bin', import.meta.url)); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); })();
const [nl, nr, nat, nax, nc, nth] = [...f.slice(0, 6)] as [number, number, number, number, number, number], o = 7 + nr + nat + nax + nth, stride = 2 + 3 * (nr - 1) + nc * (nr - 1) + nr * nat + nr * nax * 3 + nax + nc * nth;
const old = [0, 1, 2].map(k => { const w = Array.from({ length: nl }, (_, l) => f[o + 4 * nl + l * stride]! * f[o + nl + 3 * l + k]!), all = w.reduce((a, b) => a + b, 0); return w.map(x => x / all); });
const eye = { channels: EYE_WAVELENGTHS_UM.map((um): [number, number][] => [[um, 1]]), z: 0 }, shares = sharesOf(eye);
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

it('keeps the ground and sea grain in the cloud ground shader', () => {
  const radiusKm = 6371, footKm = 2;
  const places: [number, number, number][] = Array.from({ length: 40 }, (_, i) => {
    const azimuth = i * 2.4, z = 0.95 - i * 0.047, r = Math.sqrt(1 - z * z);
    return [r * Math.cos(azimuth), r * Math.sin(azimuth), z];
  });
  const given = new Float32Array(places.flatMap(direction => [...direction.map(x => x * radiusKm), 0]));
  const grain = config.slice(config.indexOf('fn cl_hash('), config.indexOf('fn cl_billow_at('));
  const code = `${lattice}
${grain}
@group(0) @binding(0) var<storage, read> points: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> seen: array<vec2f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = points[id.x].xyz;
  seen[id.x] = vec2f(cl_fbm(p, 60.0, 0.05, ${footKm}.0, 0.55, 301u), cl_fbm(p, 9.0, 0.05, ${footKm}.0, 0.4, 311u));
}`;
  const seen = runNative(code, [given, new Float32Array(2 * places.length)], places.length);
  let difference = 0, magnitude = 0;
  places.forEach((direction, i) => grains(direction, radiusKm, footKm).forEach((value, k) => {
    difference = Math.max(difference, Math.abs(seen[2 * i + k]! - value));
    magnitude = Math.max(magnitude, Math.abs(value));
  }));
  expect(magnitude).toBeGreaterThan(0.5);
  expect(difference).toBeLessThan(0.02);
});
