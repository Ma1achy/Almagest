import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { expect, it } from 'vitest';
import { LOOKS, lookLevels, lookUniform, lookWeights } from '../../../../../src/engine/render/camera/graph/looks';
import { blur, level, scatter, tap } from './meter/pyramid';
import { AREA, newTone, SIZE } from './world-film';

const [W, H] = SIZE, BAR = [200, 240] as const, ROW = H / 2, CD_PER_NMGY = 1.08e-4;
const tone = newTone(), laws = tone.slice(0, tone.indexOf('fn look_colour'));
const run = (code: string, look: Float32Array, rows: Float32Array, state: Float32Array) => {
  const told = new Float32Array(rows.length);
  new WgslExec(new WgslParser().parse(`${code}
struct Obs { screen_cfg: vec4f, flux_cfg: vec4f }
@group(0) @binding(0) var<storage, read> obs: Obs;
@group(0) @binding(1) var<uniform> look: LookUniform;
@group(0) @binding(2) var<storage, read> meter_: array<f32>;
@group(0) @binding(3) var<storage, read> rows: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> told: array<vec4f>;`)).dispatchWorkgroups('main', [rows.length / 4, 1, 1], { 0: { 0: Float32Array.of(W, H, 0, 0, AREA, 0, 0, 0), 1: { uniform: look }, 2: state, 3: rows, 4: told } });
  return told;
};

// A dark upright bar before an even grey, through the pyramid and the curve of a look: the levels of the screen along one row
function screen(whiteCdM2: number, grey: number, bar: number) {
  const shown = LOOKS.signature, look = lookUniform(shown, H, 1), n = lookLevels(H), weights = lookWeights(shown, H), black = 1e-3;
  const state = new Float32Array(156), white = whiteCdM2 / CD_PER_NMGY;
  state.set([black * white, white, 20], 5);
  const lightAt = (x: number) => x >= BAR[0] && x < BAR[1] ? bar : grey;
  const [greyLog, barLog] = run(`${laws}\n@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { told[id.x] = vec4f(look_log(rows[id.x].xyz, ${black}, look)); }`, look, Float32Array.of(grey, grey, grey, 0, bar, bar, bar, 0), state).filter((_, i) => i % 4 === 0) as unknown as [number, number];
  const taps = [.125, .375, .375, .125], first = (of: (x: number) => number) => (x: number) => taps.reduce((sum, w, i) => sum + w * of(Math.min(W - 1, Math.max(0, 2 * x + i - 1))), 0);
  const light = blur(W / 2, H / 2, n, first(lightAt)), logs = blur(W / 2, H / 2, n, first(x => x >= BAR[0] && x < BAR[1] ? barLog : greyLog));
  let above: ReturnType<typeof level> | undefined;
  for (let i = n - 2; i >= 0; i--) {
    const here = logs[i]!, rows = new Float32Array(here.v.length * 4);
    here.v.forEach((fine, at) => rows.set([fine, tap(logs[i + 1]!, (at % here.w + .5) / here.w, (Math.floor(at / here.w) + .5) / here.h)], 4 * at));
    const bands = run(`${laws}\n@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { told[id.x] = vec4f(look_band(rows[id.x].x, rows[id.x].y, look)); }`, look, rows, state), before = above;
    above = level(here.w, here.h, (x, y) => (before ? tap(before, (x + .5) / here.w, (y + .5) / here.h) : 0) + weights[i + 1]![1] * bands[4 * (y * here.w + x)]!);
  }
  const glow = scatter(light, weights.map(([wide]) => wide)), given = new Float32Array(8 * W);
  for (let x = 0; x < W; x++) {
    const u = (x + .5) / W, v = ROW / H, l = lightAt(x) * white * AREA, g = tap(glow, u, v);
    given.set([l, l, l, tap(logs[0]!, u, v), g, g, g, tap(above!, u, v)], 8 * x);
  }
  const code = tone.replace(/textureSampleLevel\(look_sum[^)]*\)/g, 'rows[2u * u32(p.x) + 1u]').replace(/textureSampleLevel\(look_blur[^)]*\)\.a/g, 'rows[2u * u32(p.x)].a');
  const told = run(`${code}\n@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { if (id.x < ${W}u) { told[id.x] = vec4f(linear_to_srgb(look_developed(rows[2u * id.x].xyz, vec2f(f32(id.x) + .5, ${ROW}.))), 1.); } }`, look, given, state);
  return Array.from({ length: W }, (_, x) => 255 * told[4 * x + 1]!);
}
const rim = (row: readonly number[]) => { const even = row[4]!; return Math.max(...row.slice(4, BAR[0] - 1), ...row.slice(BAR[1] + 1, W - 4)) - even; };

it('lays no light rim round a dark body by day, at any exposure', () => {
  for (const whiteCdM2 of [200, 1e4, 1e6]) for (const grey of [.03, .18, .6]) for (const bar of [.05, .4]) expect(rim(screen(whiteCdM2, grey, grey * bar)), `${whiteCdM2} cd/m2, grey ${grey}, bar ${bar}`).toBeLessThan(.5);
}, 240_000);

it('still raises the detail of faint light, where the same bar has its rim', () => {
  expect(rim(screen(1e-3, .18, .009))).toBeGreaterThan(5);
}, 60_000);
