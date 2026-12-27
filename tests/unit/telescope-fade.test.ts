import { expect, it } from 'vitest';
import { fadeIn } from '../../src/engine/gpu/telescope-fade';
import { PHYSICAL_CAMERA_PRESETS } from '../../src/engine/config/physical-cameras.gen';
import { SURVEY_PRESETS } from '../../src/makers/galaxy/survey-presets.gen';
import type { Kernel, OpticalGrid } from '../../src/engine/camera/observe/psf';
import { wingShare, wingsOf } from '../../src/engine/camera/observe/wings';
import { wingsCode } from '../../src/engine/gpu/telescope-wings';
import { GLARE, seen } from '../psf/seen';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';

it('goes from Gaussians to the whole kernel in small even steps, with all the light in each', () => {
  const grid: OpticalGrid = { camera: PHYSICAL_CAMERA_PRESETS.alexa65, survey: SURVEY_PRESETS.alexa65_rgb, pixelScaleArcsec: 20 }, makers = fadeIn(new Map()), all: Kernel[][] = [];
  for (let s = makers.next(); ; s = makers.next()) { all.push(s.value(grid, 3023)); if (s.done) break; }
  expect(all).toHaveLength(8);
  const w = wingsOf(grid.camera, grid.survey.wavelengthsUm, 20), R = all.at(-1)![1]!.radius;
  expect(R).toBeGreaterThan(24);
  const views = all.map(ks => seen(ks[1]!, w, R)), apart = (a: Float64Array, b: Float64Array) => a.reduce((d, v, i) => d + Math.abs(v - b[i]!), 0);
  for (const ks of all) for (const k of ks) expect(k.flux.reduce((a, v) => a + v, 0)).toBeCloseTo(1, 9);
  const steps = views.slice(1).map((v, i) => apart(views[i]!, v)), way = apart(views[0]!, views[3]!);
  console.log('light moved a step', steps.map(x => x.toExponential(1)).join(' '));
  // From the first mixture to the middle, then to the whole: no step takes more than its share.
  for (const s of steps.slice(0, 3)) expect(s).toBeLessThan(way / 3 * 1.05);
  for (const s of steps.slice(3)) expect(s).toBeLessThan(steps.slice(3).reduce((a, v) => a + v) / 4 * 1.05);
}, 60000);

it('counts the far wings as the shader draws them', () => {
  const whole = wingsCode(false), camera = PHYSICAL_CAMERA_PRESETS.alexa65, wavelengths = SURVEY_PRESETS.alexa65_rgb.wavelengthsUm;
  expect(Number(/const GRID = (\d+)u/.exec(whole)![1])).toBe(GLARE);
  // The interpreter runs the text of the two passes that draw; the list before them holds one bright pixel, and white is 1.
  const from = whole.indexOf('const RAYS_MAX'), text = whole.slice(from), cut = (a: string, b: string) => { const i = text.indexOf(a); return text.slice(i, text.indexOf(b, i)); };
  const code = `@group(0) @binding(1) var<storage, read_write> scene: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> result: array<vec4f>;
fn sceneAt(i: u32) -> vec4f { return scene[i]; }
fn resultAt(i: u32) -> vec3f { return result[i].xyz; }
fn setResult(i: u32, rgb: vec3f, source: u32) { result[i] = vec4f(rgb, scene[source].w); }
fn white() -> f32 { return 1.0; }
` + (cut('const RAYS_MAX', '@group(0) @binding(6)') + cut('// The part of a pixel', 'var<workgroup>') + text.slice(text.indexOf('fn grid_size'))).replace(/atomic<u32>/g, 'u32').replace('let a = vec2u(q);', 'let a = vec2u(floor(q));').replace(/atomicLoad\(&([\w.]+)\)/g, '$1');
  const R = 48, n = 2 * R + 1, reach = 24, BRIGHT = 1000, w = wingsOf(camera, wavelengths, 20), side = 2 * reach + 1;
  const kernel: Kernel = { radius: reach, flux: new Float64Array(side * side).fill(0.4 / side ** 2) }, params = new Float32Array(20 + 12 * 12), words = new Uint32Array(params.buffer), share = [0, 1, 2].map(c => wingShare(w, reach, GLARE, c));
  kernel.flux[(side * side - 1) / 2]! += 0.6;
  // As TelescopeWings.prepare writes them.
  words.set([n, n, n, w.rays.length]); params[4] = reach; params[5] = 4; words[6] = 0;
  params.set(w.round, 8); params.set([w.scatter.amp, w.scatter.core, w.scatter.beta], 12); params.set(share, 16);
  w.rays.forEach((s, i) => params.set([s.x, s.y, 0, 0, ...s.k, 0, ...s.r0.map(x => x * x)], 20 + 12 * i));
  // The interpreter does not round down: neither quotients of whole numbers nor what becomes one.
  expect(code).toContain('vec2u(floor(q))');
  expect((n + GLARE - 1) % GLARE).toBe(0);
  const scene = new Float32Array(4 * n * n), result = new Float32Array(4 * n * n), list = new Float32Array(12), grid = Math.ceil(n / GLARE), glare = new Float32Array(4 * grid * grid), middle = 4 * R * (n + 1);
  scene.set([BRIGHT, BRIGHT, BRIGHT, 0], middle);
  for (let y = -reach; y <= reach; y++) for (let x = -reach; x <= reach; x++) for (let c = 0; c < 3; c++) result[4 * ((y + R) * n + x + R) + c] = BRIGHT * kernel.flux[(y + reach) * side + x + reach]!;
  new Uint32Array(list.buffer)[0] = 1; list.set([R + 0.5, R + 0.5, GLARE, 0, BRIGHT, BRIGHT, BRIGHT, 0], 4);
  const exec = new WgslExec(new WgslParser().parse(code)), bind = { 0: { 0: params, 1: scene, 2: result, 3: list, 4: glare, 5: new Float32Array(4) } };
  exec.dispatchWorkgroups('spread_wings', [Math.ceil(grid / 8), Math.ceil(grid / 8), 1], bind);
  exec.dispatchWorkgroups('add_wings', [Math.ceil(n / 8), Math.ceil(n / 8), 1], bind);
  const want = seen(kernel, w, R);
  // What the source gives up is exact; the wings are drawn on a coarser grid, so they are compared as light on a ring past the square's soft edge.
  expect(result[middle + 1]! / BRIGHT).toBeCloseTo(kernel.flux[(side * side - 1) / 2]! - share[1]!, 6);
  expect(Math.abs(result[middle + 1]! / BRIGHT - want[(want.length - 1) / 2]!)).toBeLessThan(0.03 * share[1]!);
  let drawn = 0, told = 0;
  for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) { const q = Math.max(Math.abs(x), Math.abs(y)); if (q > reach + 5 && q < R - 4) { drawn += result[4 * ((y + R) * n + x + R) + 1]! / BRIGHT; told += want[(y + R) * n + x + R]!; } }
  console.log('shader and test along the axis and the diagonal', [30, 34, 38, 42].map(q => [[q, 0], [0, q], [q, q]].map(([x, y]) => { const o = (y! + R) * n + x! + R; return `${(result[4 * o + 1]! / BRIGHT).toExponential(2)}/${want[o]!.toExponential(2)}`; }).join(' ')).join(' | '));
  console.log('light on the ring: shader', drawn.toExponential(3), 'test', told.toExponential(3), 'given up', share[1]!.toExponential(3));
  expect(told).toBeGreaterThan(0); expect(Math.abs(drawn / told - 1)).toBeLessThan(0.05);
}, 120000);
