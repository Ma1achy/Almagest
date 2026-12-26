/** What hangs in the air by the state of a place (src/makers/ground/effects; engine/body/shaders/mist.wgsl, mist_law), run by the wgsl_reflect interpreter, against numbers from the old program's own code (cloud/planet-effects, shots.rs). */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import mist from '../../src/engine/body/shaders/mist.wgsl?raw';
import { exact } from './river-wgsl';
import { EFFECTS, LAWS, MILD, type Effect, devil, inAir, movesSnow } from '../../src/makers/ground/effects/index';
import { EFFECT_HEAD, makeEffect } from '../../src/makers/ground/effects/grid';
import { keptOf } from '../../src/makers/ground/kept';

const old = (JSON.parse(readFileSync(new URL('../fixtures/effects-laws.json', import.meta.url), 'utf8')) as { at: [number, number, number, number, number][] }).at;
const part = (a: string, b: string) => { const i = mist.indexOf(a), j = mist.indexOf(b, i); if (i < 0 || j < 0) throw Error(`Not in the mist: ${a}`); return mist.slice(i, j); };
const text = part('fn stream_mul', '// One drop of a fall') + part('fn law_step', '// How haze throws light on') + part('fn mist_number', 'fn mist_cell');

/** The states that no picture of the engine has yet: mist in a wood, and fume over a flow. */
const wood = { ...MILD, t: 8, rh: 1.0012, haze: 0.05, wind: 1 }, flow = { ...MILD, t: 22, lava: 1400, excess: 60, wind: 5 }, on = EFFECTS.halo!, bare = { ...on, ice: undefined };
const cases: [string, Effect, keyof typeof LAWS][] = [...Object.entries(EFFECTS).filter(([n]) => n in LAWS).map(([n, e]) => [n, e, n] as [string, Effect, keyof typeof LAWS]), ['mist in a wood', { ...bare, state: wood }, 'damp'], ['fume over a flow', { ...bare, state: flow }, 'fume'], ['halo', on, 'crystals'], ['night-shining cloud', EFFECTS['night-cloud']!, 'night cloud'], ['sheet of drops', EFFECTS.cloudlets!, 'sheet']];
const way = (az: number, el: number) => { const a = az * Math.PI / 180, e = el * Math.PI / 180; return [Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e)].map(x => x.toFixed(9)).join(', '); };
it.each(cases)('%s: at each place the old law\'s number', (name, e, which) => {
  const { words, bodies } = makeEffect(e), b = bodies.find(x => x.law === which)!, law = LAWS[which], at = old.filter(q => q[0] === law), f = new Float32Array(words.buffer), points = new Float32Array(4 * at.length), out = new Float32Array(at.length);
  // The old numbers were taken over level ground at 0, with what stands there at 0, 0.
  f.fill(0, EFFECT_HEAD, EFFECT_HEAD + words[0]! ** 2); at.forEach((q, i) => points.set([q[1], q[2], q[3]], 4 * i));
  const m = `MistBody(vec3f(1.0), ${b.much.toFixed(9)}, ${b.a.toFixed(6)}, ${law}.0, vec2f(0.0), 0.0)`, low = Math.PI / 9;
  const code = `${exact(text)}
struct MistBody { half: vec3f, loss: f32, size: f32, seed: f32, wind: vec2f, pull: f32 }
struct Air { mist: vec4f }
@group(0) @binding(0) var<storage, read> store: array<u32>;
@group(0) @binding(1) var<storage, read> points: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> out: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { ${which === 'night cloud' ? `let one = law_night(points[id.x].xyz, vec3f(${way(24, -9)}), 6.0, 1.0); out[id.x] = one.y;` : which === 'sheet' ? `let d = points[id.x].xyz; let one = law_sheet(d, 6.0); let left = exp(-one.x); let sun = vec3f(${way(30, 45)}); if (one.x > 0.0) { out[id.x] = law_drops(dot(d, sun), one.y).y * one.x * left * 0.0795775 + max(1.0 - left * (1.0 + one.x), 0.0) * 0.55 * sun.z / 3.14159265; }` : which === 'crystals' ? `let one = law_crystals(${m}, points[id.x].xyz, vec3f(${Math.cos(low)}, 0.0, ${Math.sin(low)}), 0.0, vec3f(1.0)); out[id.x] = one.y;` : `out[id.x] = mist_law(${m}, points[id.x].xyz);`} }`.replaceAll('air.store[', 'store[').replaceAll('air.mist.y', '6.0');
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', [at.length, 1, 1], { 0: { 0: words, 1: points, 2: out } });
  const most = Math.max(...at.map(q => q[4])), off = at.map((q, i) => Math.abs(out[i]! - q[4])); console.log(name, at.length, 'places, most', most.toPrecision(3), 'off by at most', Math.max(...off).toPrecision(2));
  // The gusts are kept in bytes: two hundredths of the snow's law.
  expect(at.length).toBe(60); expect(Math.max(...off)).toBeLessThan((which === 'spindrift' ? 0.04 : 2e-3) * most); expect(e.on in EFFECTS).toBe(false);
}, 120000);
it('gives nothing where its means are missing', () => {
  const all: Record<string, string[]> = { spindrift: ['damp', 'spindrift'], sparkle: ['damp'], halo: ['damp', 'crystals'], pillar: ['damp', 'crystals'], 'wet-tor': ['damp'], 'canyon-dawn': [], 'canyon-dusk': [], cloudlets: ['sheet'], 'river-glint': [], 'moon-ring': ['damp', 'sheet'], 'canyon-moon': [], pollen: ['damp'], fireflies: ['damp'], 'wood-mist': ['damp'], mirage: [], aurora: ['damp'], 'aurora-breakup': ['damp'], 'aurora-quiet': ['damp'], 'aurora-corona': ['damp'], 'aurora-ribbon': ['damp'], 'aurora-plane': [], 'aurora-orbit': [] };
  for (const [name, e] of Object.entries(EFFECTS)) { const { eye, look } = keptOf(e.on); expect(inAir(e, eye, look).map(b => b.law), name).toEqual(all[name] ?? [name.replace('-', ' ')]); expect(inAir({ ...e, sheet: undefined, state: { ...MILD, haze: 0 } }, eye, look), name).toEqual([]); }
  expect(devil({ ...EFFECTS.devil!.state, wind: 9 })).toBe(0); expect(devil({ ...EFFECTS.devil!.state, rh: 0.6 })).toBe(0); expect(movesSnow({ ...MILD, snowAge: 1000 })).toBeGreaterThan(movesSnow(MILD));
});
it('lets them hug the ground as the maker has it', () => {
  const { words } = makeEffect('rockfall'), n = words[0]!, f = new Float32Array(words.buffer), at = [[0, 0], [17, 250], [140, 151], [298, 3]] as const, out = new Float32Array(at.length), points = Float32Array.from(at.flatMap(([i, j]) => [f[2]! + i * f[1]!, f[3]! + j * f[1]!, 0, 0]));
  const code = `${exact(text)}
struct MistBody { half: vec3f, loss: f32, size: f32, seed: f32, wind: vec2f, pull: f32 }
struct Air { mist: vec4f }
@group(0) @binding(0) var<storage, read> store: array<u32>;
@group(0) @binding(1) var<storage, read> points: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> out: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { out[id.x] = law_ground(points[id.x].xy); }`.replaceAll('air.store[', 'store[').replaceAll('air.mist.y', '6.0');
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', [at.length, 1, 1], { 0: { 0: words, 1: points, 2: out } });
  at.forEach(([i, j], k) => expect(Math.abs(out[k]! - f[EFFECT_HEAD + j * n + i]!), `${i} ${j}`).toBeLessThan(2e-2));
});
it('snow glitters flake by flake as it did', () => {
  const was = JSON.parse(readFileSync(new URL('../fixtures/effects-glitter.json', import.meta.url), 'utf8')) as number[][], out = new Float32Array(was.length), flat = part('fn law_bit', '// Light that flakes on the ground');
  new WgslExec(new WgslParser().parse(`${exact(part('fn stream_mul', '// One drop of a fall') + flat)}
@group(0) @binding(0) var<storage, read> at: array<f32>;
@group(0) @binding(1) var<storage, read_write> got: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let i = 10u * id.x; got[id.x] = law_glitter(vec3f(at[i], at[i + 1u], at[i + 2u]), vec3f(at[i + 3u], at[i + 4u], at[i + 5u]), vec3f(at[i + 6u], at[i + 7u], at[i + 8u]), at[i + 9u], 0.00465); }`)).dispatchWorkgroups('main', [was.length, 1, 1], { 0: { 0: new Float32Array(was.flatMap(w => w.slice(0, 10))), 1: out } });
  const off = was.map((w, i) => Math.abs(out[i]! - w[10]!) / Math.max(w[10]!, 0.1)); console.log('glitter: far off by more than 1 %', off.filter(o => o > 0.01).length, 'of', was.length, off.map(o => o.toFixed(3)).join(' ')); expect(off.filter(o => o > 0.01).length).toBeLessThan(3);
}, 120000);
