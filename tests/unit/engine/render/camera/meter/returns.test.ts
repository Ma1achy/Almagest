import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { METER_STATE_WORDS } from '../../../../../../src/engine/render/camera/developed/numbers';
import meter from '../../../../../../src/engine/render/camera/meter/auto-exposure-hist.wgsl?raw';
import bins from '../../../../../../src/engine/render/camera/meter/bins.wgsl?raw';
import { evenly, spread } from './counted';
import numbers from '../../../../../../src/core/math/numbers.wgsl?raw';
import reading from '../../../../../../src/engine/render/camera/meter/light-reading.wgsl?raw';

const upTo = (s: string, end: string) => s.slice(0, s.indexOf(end));
const body = meter.slice(meter.indexOf('  if (tid != 0u) {\n    return;\n  }\n') + 34), adapt = upTo(body, '\n}\n'), after = body.slice(adapt.length + 3);
const code = `${spread}
${numbers}
${upTo(bins, '// Bins 0-63 hold').replace('// #import ./point-types.wgsl', '').replace(/^\/\/.*$/gm, '')}
@group(0) @binding(0) var<storage, read> u_ae: AutoExposureUniform;
@group(0) @binding(1) var<storage, read> given: array<u32>;
@group(0) @binding(2) var<storage, read_write> auto_exp_state: array<f32>;
const AUTO_EXPOSURE_MIN_LOG2 = -14.; const AUTO_EXPOSURE_MAX_LOG2 = 8.; const AUTO_EXPOSURE_HIST_BINS = 64u;
${bins.slice(bins.indexOf('fn level_width()'), bins.indexOf('fn level_bin('))}${bins.slice(bins.indexOf('const LEVEL_SPAN'), bins.indexOf('fn level_offset'))}
var<private> sh_counts: array<u32, 640>; var<private> aim: array<f32, 8>; var<private> aim_starlit: f32; var<private> aim_world: vec2f; var<private> aim_shade: f32; var<private> aim_held: f32;
${meter.slice(meter.indexOf('// A dark lane'), meter.indexOf('@compute @workgroup_size(64)'))}
${reading}
${after}
@compute @workgroup_size(1) fn main() { for (var i = 0u; i < 640u; i++) { sh_counts[i] = given[i]; }
${adapt}
}`;
const made = new WgslParser().parse(code);
// source: bench reading for a bright day, white 2.5e8 nMgy
const lit = (stop: number) => { const n = new Uint32Array(256); for (let k = -3; k <= 3; k++) { n[stop + 14 + k] = 4000; n[64 + stop + 14 + k] = 16000; } return evenly(n); },
  DARK = (() => { const n = new Uint32Array(256); n[0] = 28000; n[64] = 112000; return evenly(n); })(),
  NOTHING = new Uint32Array(640);
function run(state: Float32Array, picture: Uint32Array, share: number, film = false) {
  const u = new Float32Array(80);
  if (film) { u.set([1e8, .5, .18, 0], 52); u[56] = 1; u[68] = 1; }
  u.set([2, 0, 0.64, 1.28, share, 1, 1200, 100, 1.28, 0.02, 0, 1e-12]);
  u.set([1e-3, 0, 0], 16);
  u[23] = 1;
  u.set([1, 0, 0, 1, 100, 102400], 24);
  u.set([.02, .995, 2, 0], 36);
  u.set([.8, .085, 2.5, 48], 40);
  u.set([.3, .6, 0, 1], 44);
  new WgslExec(made).dispatchWorkgroups('main', 1, { 0: { 0: u, 1: picture, 2: state } });
}
const fresh = () => { const s = new Float32Array(METER_STATE_WORDS); s.set([1, 1, .24]); return s; }, SHARE = 1 - Math.exp(-(1 / 30) / .45);
const settled = (stop: number) => { const s = fresh(); run(s, lit(stop), 1); return s; };

it('keeps its reading while a picture has no light in it', () => {
  const s = settled(27),
    was = [...s];
  expect(s[6]).toBeGreaterThan(1e7);
  for (let i = 0; i < 40; i++) run(s, i % 2 ? DARK : NOTHING, SHARE);
  [0, 1, 2, 5, 6, 7, 144].forEach(k => expect(s[k]! / Math.max(was[k]!, 1e-30), String(k)).toBeCloseTo(was[k] ? 1 : 0, 4));
  const first = fresh(); run(first, DARK, 1); expect(first[6]).toBeGreaterThan(0); expect(first[6]).toBeLessThan(1e-3);
});
it('comes back from the darkest reading there is to the bright picture after it', () => {
  const day = settled(27),
    s = fresh();
  run(s, DARK, 1);
  expect(s[6]).toBeCloseTo(2 ** -13, 9);
  for (let i = 0; i < 30 * 12; i++) run(s, lit(27), SHARE);
  [0, 2, 6, 7].forEach(k => expect(s[k]! / day[k]!, String(k)).toBeCloseTo(1, 1));
  expect(s[144]).toBeCloseTo(day[144]!, 2);
});
it('passes from day to dusk and back, and rests where it was', () => {
  const day = settled(27),
    s = Float32Array.from(day);
  for (let i = 0; i < 60; i++) run(s, lit(9), SHARE);
  expect(s[6]).toBeLessThan(day[6]! / 100);
  for (let i = 0; i < 6; i++) run(s, DARK, SHARE);
  for (let i = 0; i < 30 * 12; i++) run(s, lit(27), SHARE);
  [0, 2, 6].forEach(k => expect(s[k]! / day[k]!, String(k)).toBeCloseTo(1, 1));
});
it('drops what is no number', () => {
  const day = settled(27);
  for (const bad of [NaN, Infinity, -Infinity]) {
    const s = Float32Array.from(day);
    for (const k of [0, 2, 5, 6, 7, 144]) s[k] = bad;
    for (let i = 0; i < 3; i++) run(s, lit(27), SHARE);
    expect([...s].every(Number.isFinite), String(bad)).toBe(true);
    [0, 2, 6].forEach(k => expect(s[k]! / day[k]!).toBeCloseTo(1, 1));
  }
});
it('drops it as well from the film of a world and from the light that its sun gives', () => {
  const day = fresh(); run(day, lit(27), 1, true); for (const k of [146, 148, 150]) expect(day[k], String(k)).toBeGreaterThan(0);
  for (const bad of [NaN, Infinity]) {
    const s = Float32Array.from(day);
    for (const k of [146, 148, 150]) s[k] = bad;
    for (let i = 0; i < 3; i++) run(s, lit(27), SHARE, true);
    [146, 148, 150].forEach(k => expect(s[k]! / day[k]!, `${bad} ${k}`).toBeCloseTo(1, 3));
  }
  const s = Float32Array.from(day);
  for (let i = 0; i < 20; i++) run(s, i % 2 ? DARK : NOTHING, SHARE, true);
  [146, 148, 150].forEach(k => expect(s[k]! / day[k]!, `dark ${k}`).toBeCloseTo(1, 3));
});
it('counts light that only the blue cone sees', () => { expect(bins).toContain('max(dot(em,u_ae.surface.xyz),.02*max(em.x,max(em.y,em.z)))/obs.flux_cfg.x'); });
