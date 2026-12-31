import { expect, it } from 'vitest';
import { able, drawNative } from '../../../../helpers/native';
import lattice from '../../../../../../src/core/random/lattice.wgsl?raw';
import noise from '../../../../../../src/makers/land/terrain/rock-look/solid/noise.wgsl?raw';
import { LANDS } from '../../../../../../src/makers/land/terrain/patterns/scenes';
import { blank, reset, type Site } from '../../../../../../src/makers/land/terrain/patterns/tiles';
import { reachableShader } from '../../../../../../src/engine/render/matter/surface/reachable';

const chips = import.meta.glob<string>('../../../../../../src/makers/land/terrain/patterns/chip/*.wgsl', { query: '?raw', import: 'default', eager: true });

it.runIf(able).each(Object.entries(chips).map(([path, code]) => [path.split('/').at(-1)!.replace('.wgsl', ''), code] as const))('gives on the chip the ground that the law of %s gives here', (id, code) => {
  const land = LANDS[id]!.make(), side = 48, { cam } = land;
  const asked = new Float32Array(8 * side * side);
  for (let k = 0; k < side * side; k++) {
    // from the feet of the eye to thirty metres off, at the width of a pixel there
    const away = 1.5 * 20 ** (Math.floor(k / side) / side), turn = (k % side / side - .5) * 1.4 + cam.yaw * Math.PI / 180;
    const x = cam.x + away * Math.cos(turn), y = cam.y + away * Math.sin(turn), fp = away / 900;
    asked.set([x, y, land.base(x, y, fp), fp, .12 * Math.sin(k), .1 * Math.cos(1.7 * k)], 8 * k);
  }
  const found = drawNative(reachableShader([lattice, noise, `
fn lawHollow(reachM: f32) -> f32 { return 0.01; }
fn lawRise(reachM: f32) -> f32 { return 0.02; }`, code, `
@group(0) @binding(0) var<storage, read> asked: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> out: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let n = id.y * ${side}u + id.x;
  let at = asked[2u * n];
  let made = lawMatter(at.xyz, asked[2u * n + 1u].xy, at.w);
  out[2u * n] = vec4f(made.sent, made.heightM);
  out[2u * n + 1u] = vec4f(lawBase(at.x, at.y, at.w), made.rough, made.wet, made.open);
}`].join('\n'), ['main']), [asked, new Float32Array(8 * side * side)], [side, side], 1);
  let colour = 0, height = 0, base = 0, most = 0, tall = 0;
  const S = blank();
  for (let k = 0; k < side * side; k++) {
    const [x, y, z, fp, gx, gy] = [...asked.slice(8 * k, 8 * k + 6)] as [number, number, number, number, number, number];
    const slope = Math.hypot(gx, gy), up = Math.sqrt(1 + slope ** 2);
    const Q = { x, y, z, at: z, z0: z, cut: 0, gx, gy, slope, k: up, up: 1 / up, nx: -gx / up, ny: -gy / up, nz: 1 / up, fp: fp * Math.min(up, 4), solid: false, hollow: () => .01, rise: () => .02 } as Site;
    land.matter(Q, reset(S), false);
    const h = S.h * Math.min(up, 1.8) / (1 + (up / (land.steep ?? 5)) ** 2), off = Math.abs(h - found[8 * k + 3]!);
    colour += Math.hypot(S.r - found[8 * k]!, S.g - found[8 * k + 1]!, S.b - found[8 * k + 2]!) / side ** 2;
    height += off / side ** 2;
    most = Math.max(most, off);
    tall += Math.abs(h) / side ** 2;
    base = Math.max(base, Math.abs(z - found[8 * k + 4]!));
  }
  console.log(id, { colour, height, most, tall, base });
  expect(tall).toBeGreaterThan(0);
  expect(colour).toBeLessThan(.004);
  expect(height).toBeLessThan(.02 * tall);
  expect(base).toBeLessThan(.002);
});
