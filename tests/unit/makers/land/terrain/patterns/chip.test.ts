import { expect, it } from 'vitest';
// @ts-expect-error a tool of the build, written in JavaScript
import { LANDS as LANDS_OF_CHIP, opened, written } from '../../../../../../tools/build/law/write.mjs';
import { able, drawNative } from '../../../../helpers/native';
import lattice from '../../../../../../src/core/random/lattice.wgsl?raw';
import noise from '../../../../../../src/makers/land/terrain/rock-look/solid/noise.wgsl?raw';
import { LANDS as KINDS } from '../../../../../../src/makers/land/terrain/patterns/scenes';
import { LANDS as ROCKS } from '../../../../../../src/makers/land/terrain/rock-look/scenes';
import { blank, reset, wetted, type Site } from '../../../../../../src/makers/land/terrain/patterns/tiles';
import { reachableShader } from '../../../../../../src/engine/render/matter/surface/reachable';

// in the colours of a screen, as the modules of this test see them
const modules = await opened('screen');

it.runIf(able).each(LANDS_OF_CHIP as string[])('gives on the chip the ground that the law of %s gives here', id => {
  const code = written(modules, id) as string;
  const land = (KINDS[id] ?? ROCKS[id.slice('rock-'.length)])!.make(), side = 48, { cam } = land;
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
    const { h } = S, off = Math.abs(h - found[8 * k + 3]!);
    colour += Math.hypot(...[S.r, S.g, S.b].map((dry, c) => wetted(dry, S.wet) - found[8 * k + c]!)) / side ** 2;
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
