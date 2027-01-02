import { writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
// @ts-expect-error a tool of the build, written in JavaScript
import { opened, written } from '../../../../../tools/build/law/write.mjs';
import { able, drawNative } from '../../../helpers/native';
import { add, scale, unit } from '../../../../../src/core/math/vec';
import { EAST, NORTH, PLACE } from '../../../../../src/makers/land/terrain/landforms/scene';
import { landKind } from '../../../../../src/makers/land/terrain/patterns/place';
import { GROUND_CELL_M } from '../../../../../src/engine/render/matter/surface/soil';
import { reachableShader } from '../../../../../src/engine/render/matter/surface/reachable';
import { validateWgsl } from '../../../helpers/native/validate';
import { lawCode, seesLaws } from '../../../../../src/engine/render/ground/law';
import { lawShares } from '../../../../../src/makers/land/terrain/patterns/sight';
import { shaderStats, surfaceHitCode } from '../../../../../src/engine/render/matter/surface/shader';
import { materialFrame } from '../../../../../src/kinds/land/planet/land/page/material';

const at = (um: number) => ({ channels: [[[um, 1]], [[um, 1]], [[um, 1]]] as [number, number][][], z: 0 });
const laws = import.meta.glob<string>('../../../../../src/makers/land/terrain/patterns/chip/*.gen.wgsl', { query: '?raw', import: 'default', eager: true });

it.each(Object.entries(laws))('compiles a pixel of ground that asks %s', (path, text) => {
  const code = surfaceHitCode(materialFrame(), undefined, 'soil', lawCode(text, { id: path, radiusM: 6371e3 }, at(.55)));
  if (process.env.KEEP) writeFileSync(process.env.KEEP, code);
  validateWgsl('ground law ' + path.split('/').at(-1), code);
  expect(code).not.toContain('groundSkin(cover');
  console.log(path.split('/').at(-1), shaderStats(code));
});

it.runIf(able)('finds the place of a pixel in its land to a tenth of a millimetre on a ball as wide as the Earth', () => {
  const radiusM = 6371e3, side = 32, asked = new Float32Array(8 * side * side), want: [number, number][] = [], ground = landKind('kind-spring-pool');
  for (let k = 0; k < side * side; k++) {
    const x = 60 * Math.sin(2.3 * k), y = 45 * Math.cos(1.1 * k), h = 60 + 3 * Math.sin(k);
    const d = unit(add(scale(PLACE, radiusM), add(scale(EAST, x), scale(NORTH, y)))), at = scale(d, radiusM + h);
    const cell = at.map(v => Math.round(v / GROUND_CELL_M));
    const [east, north] = ground.flat(d);
    want.push([east, north]);
    asked.set([...cell, h, ...at.map((v, i) => v - cell[i]! * GROUND_CELL_M), 0], 8 * k);
  }
  const code = lawCode(laws[Object.keys(laws).find(path => path.endsWith('spring-pool.gen.wgsl'))!]!, { id: 'spring-pool', radiusM }, at(.55));
  const found = drawNative(reachableShader([`const GROUND_CELL = ${GROUND_CELL_M}.0;`, code.slice(0, code.indexOf('// The law of a place, asked')), code.slice(code.indexOf('fn lawPlace('), code.indexOf('fn lawSkin(')), `
@group(0) @binding(0) var<storage, read> asked: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> out: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let n = id.y * ${side}u + id.x;
  out[n] = vec4f(lawPlace(vec3i(asked[2u * n].xyz), asked[2u * n + 1u].xyz, asked[2u * n].w), 0.0, 0.0);
}`].join('\n'), ['main']), [asked, new Float32Array(4 * side * side)], [side, side], 1);
  const off = Math.max(...want.flatMap(([x, y], k) => [Math.abs(x - found[4 * k]!), Math.abs(y - found[4 * k + 1]!)]));
  console.log('place off by m', off);
  expect(off).toBeLessThan(1e-4);
});

it.runIf(able).each(['spring-pool', 'star-dunes'])('shows a pixel of %s the colours that its sheet is painted in there, with the slope and the hollows that the chip finds itself', async id => {
  const side = 40, ground = landKind('kind-' + id), { cam } = ground.land, asked = new Float32Array(8 * side * side);
  for (let k = 0; k < side * side; k++) {
    const away = Math.max(1.5, cam.up) * 20 ** (Math.floor(k / side) / side), turn = (k % side / side - .5) * 1.2 + cam.yaw * Math.PI / 180, fp = away / 900;
    const x = cam.x + away * Math.cos(turn), y = cam.y + away * Math.sin(turn);
    asked.set([x, y, ground.bed!(x, y, fp) - ground.lift, fp], 8 * k);
  }
  const code = lawCode(written(await opened('screen'), id), { id, radiusM: ground.R }, at(.55));
  const found = drawNative(reachableShader([`const GROUND_CELL = ${GROUND_CELL_M}.0;`, code.slice(0, code.indexOf('fn lawSkin(')), `
@group(0) @binding(0) var<storage, read> asked: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> out: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let n = id.y * ${side}u + id.x;
  let seen = lawSeen(asked[2u * n].xyz, 1.6 * asked[2u * n].w, asked[2u * n].w);
  out[2u * n] = vec4f(seen.matter.sent, seen.matter.rough);
  out[2u * n + 1u] = vec4f(-seen.normal.xy / max(seen.normal.z, 0.05), 0.0, 0.0);
}`].join('\n'), ['main']), [asked, new Float32Array(8 * side * side)], [side, side], 1);
  const one = { sent: new Float64Array(3), rough: 0, soil: false };
  const each: [number, number, number][] = [];
  let off = 0, bright = 0, dry = 0, lean = 0, true_ = 0;
  for (let k = 0; k < side * side; k++) {
    const [x, y, z, fp] = [...asked.slice(8 * k, 8 * k + 4)] as [number, number, number, number], d = .7 * fp;
    if (ground.land.water && ground.land.water.level(x, y) > z) continue;
    ground.paint(x, y, z + ground.lift, 0, fp, one);
    dry++;
    off += Math.hypot(...[0, 1, 2].map(c => one.sent[c]! - found[8 * k + c]!));
    bright += Math.hypot(...one.sent);
    const h = ground.bed!(x, y, fp), slope = [(ground.bed!(x + d, y, fp) - h) / d, (ground.bed!(x, y + d, fp) - h) / d];
    lean += Math.hypot(slope[0]! - found[8 * k + 4]!, slope[1]! - found[8 * k + 5]!);
    true_ += Math.hypot(...slope);
    each.push([Math.hypot(slope[0]! - found[8 * k + 4]!, slope[1]! - found[8 * k + 5]!), Math.hypot(...slope), Math.hypot(found[8 * k + 4]!, found[8 * k + 5]!)]);
  }
  console.log(id, 'dry spots', dry, 'colour off by', (off / bright).toFixed(4), 'slope off by', (lean / true_).toFixed(4), 'of', (true_ / dry).toFixed(3));
  each.sort((a, b) => a[0] - b[0]);
  expect(dry).toBeGreaterThan(300);
  expect(off / bright).toBeLessThan(.05);
  // a sheet damps its small relief on steep ground, a pixel does not, so only the half that is nearest is held to it
  expect(each[Math.floor(.5 * each.length)]![0]).toBeLessThan(.08);
});

it('asks the laws only for light that an eye sees', () => {
  expect(seesLaws(at(.55))).toBe(true);
  expect(seesLaws(at(10))).toBe(false);
  expect(lawShares({ channels: [[[.64, 1]], [[.595, 2]], [[.4, 1]]], z: 0 }).map(shares => shares.map(x => +x.toFixed(3)))).toEqual([[1, 0, 0], [.5, .5, 0], [0, 0, 1]]);
});
