/**
 * The sky of the landscape pictures (src/ground/pictures; body/heaps.wgsl), its shader's own functions run by the wgsl_reflect interpreter, against the light that the old program had at the same places and on the same rays
 * (cloud/cinematic-light, light/cloud.rs and photo-real/src/air.rs; tests/fixtures/pictures/light.json, written by that program itself).
 */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import heapsWgsl from '../../src/shaders/photometric/body/heaps.wgsl?raw';
import { PICTURES, sunOfPicture, wayOf, pictureOf } from '../../src/ground/pictures/index';
import { windWaves } from '../../src/ground/pictures/waves';
import { HEAPS_WORDS, makeHeaps } from '../../src/weather/heaps';
import mistWgsl from '../../src/shaders/photometric/body/mist.wgsl?raw';
import { lakeRipples, lakeWaves } from '../../src/ground/core';
import { namedPlace } from '../../src/ui/by-name';

/** The interpreter counts whole numbers in doubles, and its shifts to the right drag a sign along: products in halves, the high bits cut off (as river-wgsl.ts, for this file's shifts). */
const exact = (code: string) => {
  const put = (s: string, a: string | RegExp, b: string) => { const out = s.replace(a, b); if (out === s) throw new Error(`nothing like ${String(a)}`); return out; };
  let s = put(code, '{ return a * b; }', '{ let lo = (a & 65535u) * (b & 65535u); let hi = (cut(a, 16u) * (b & 65535u) + (a & 65535u) * cut(b, 16u)) & 65535u; return lo + hi * 65536u; }');
  s = put(s, 'f32(n ^ (n >> 15u)) / 4294967296.0', '(f32(cut(n ^ cut(n, 15u), 16u)) * 65536.0 + f32((n ^ cut(n, 15u)) & 65535u)) / 4294967296.0'); s = put(s, /\((\w+) >> (\d+)u\)/g, 'cut($1, $2u)'); s = put(s, 'air.store[HEAPS_HEAD + i] >> 16u', 'cut(air.store[HEAPS_HEAD + i], 16u)');
  return `fn cut(a: u32, n: u32) -> u32 { return (a >> n) & ((1u << (32u - n)) - 1u); }\n${s}`;
};
type Old = { fwd: number[]; sun: number[]; shift: number[]; open: number[][]; eye: number[]; along: number[][] };
const old = JSON.parse(readFileSync(new URL('../fixtures/pictures/light.json', import.meta.url), 'utf8')) as Record<string, Old>;
const MUL = mistWgsl.slice(mistWgsl.indexOf('fn stream_mul'), mistWgsl.indexOf('fn stream_hash')), forms = exact(MUL + heapsWgsl.slice(heapsWgsl.indexOf('const HEAPS ='), heapsWgsl.indexOf('// The light that falls on the clouds of a ball')).replace(/fn heaps_open[\s\S]*?\n(?=\/\/ Its mean)/, '').replace(/fn heaps_shaft[\s\S]*?\n}\n/, ''));
function run(words: Uint32Array, points: number[][], body: string): Float32Array {
  const rows = new Float32Array(4 + 64 * 24 + words.length + 3 & ~3), out = new Float32Array(points.length * 8);
  rows[0] = 1; rows.set([0, 0, 0, 9, 1, 1, 1, 0, 1, 0, 0, 1.3, 0, 1, 0, 0, 0, 0, 1, 1, 1, 0, 0, 1], 4); new Uint32Array(rows.buffer).set(words, 4 + 64 * 24);
  new WgslExec(new WgslParser().parse(`struct AirData { mist: vec4f, mists: array<vec4f, 384>, store: array<u32> }
@group(0) @binding(0) var<storage, read> air: AirData;
@group(0) @binding(1) var<storage, read> at: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> sent: array<vec4f>;
${forms.replace(/ && air\.body == body/, '')}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let q = at[id.x]; ${body} }`)).dispatchWorkgroups('main', [points.length, 1, 1], { 0: { 0: rows, 1: new Float32Array(points.flatMap(p => [...p, 0, 0, 0, 0].slice(0, 4))), 2: out } });
  return out;
}
for (const id of Object.keys(PICTURES).filter(x => old[x]?.fwd)) {
  const p = pictureOf(id), o = old[id]!;
  it(`${id}: camera and sun are the old ones`, () => {
    wayOf(p, p.look.az, p.look.el).forEach((x, i) => expect(x).toBeCloseTo(o.fwd[i]!, 4)); sunOfPicture(p).forEach((x, i) => expect(x).toBeCloseTo(o.sun[i]!, 4)); expect(namedPlace(id)?.name).toBe(p.name);
  });
  if (!p.heaps) continue;
  const words = makeHeaps(p.heaps, sunOfPicture(p)), f = new Float32Array(words.buffer);
  it(`${id}: the cloud waits for the same moment and shades the same places`, () => {
    expect(words.length).toBeGreaterThan(HEAPS_WORDS); expect(f[10]).toBeCloseTo(o.shift[0]!, 0); expect(f[11]).toBeCloseTo(o.shift[1]!, 0);
    const got = run(words, o.open, 'sent[2u * id.x] = vec4f(heaps_sunlit(q.xyz));'); let worst = 0, half = 0; o.open.forEach((q, i) => { worst = Math.max(worst, Math.abs(got[8 * i]! - q[3]!)); if (q[3]! > .02 && q[3]! < .98) half++; });
    console.log(id, 'share of the sun at', o.open.length, 'places,', half, 'of them half in shade: off by at most', worst.toPrecision(2)); expect(worst).toBeLessThan(.02);
  }, 300000);
  it(`${id}: sends the same light along the old rays`, () => {
    const e = o.eye, got = run(words, o.along, `let s = heaps_along(vec3f(${e.join(', ')}), normalize(q.xyz), 1e9, vec3f(1.0, 0.0, 0.0), vec3f(0.0, 1.0, 0.0), vec3f(0.0, 0.0, 1.0), 0.5, 61u); sent[2u * id.x] = vec4f(s.light, s.left); sent[2u * id.x + 1u] = vec4f(s.far, 0.0, 0.0, 0.0);`);
    const off = [0, 0, 0, 0], most = [0, 0, 0, 1]; o.along.forEach((q, i) => { for (let c = 0; c < 4; c++) { off[c] = Math.max(off[c]!, Math.abs(got[8 * i + c]! - q[3 + c]!)); most[c] = Math.max(most[c]!, q[3 + c]!); } });
    console.log(id, o.along.length, 'rays: light of the sun, of the sky, of the ground, what is left: off by at most', off.map((x, c) => (x / most[c]!).toPrecision(2)).join(', '), 'of the most'); off.forEach((x, c) => expect(x / most[c]!).toBeLessThan(.03));
  }, 300000);
}
/** The functions of small waters, with what they name. */
const water = (): string => exact(`${MUL}${mistWgsl.slice(mistWgsl.indexOf('fn mist_hash'), mistWgsl.indexOf('// Between -1 and 1.')).replace(/\((bitcast<u32>\(c\.\w\)) \* (0x\w+u)\)/g, 'stream_mul($1, $2)').replace(/h = \(h \^ \(h >> (\d+)u\)\) \* (0x\w+u);/g, 'h = stream_mul(h ^ (h >> $1u), $2);')}${mistWgsl.slice(mistWgsl.indexOf('fn mist_noise'), mistWgsl.indexOf('\n}', mistWgsl.indexOf('fn mist_noise')) + 3)}fn heaps_step(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }\nfn heaps_num(i: u32) -> f32 { return bitcast<f32>(air.store[i]); }\nfn unused(n: u32) -> f32 { return f32(n ^ (n >> 15u)) / 4294967296.0; }\nfn unused_too(i: u32) -> u32 { return air.store[HEAPS_HEAD + i] >> 16u; }\nconst HEAPS_HEAD = 32u;\n${heapsWgsl.slice(heapsWgsl.indexOf('fn heaps_grad(')).replace(/fn heaps_(ripples|under)[^\n]*\n/g, '').replace(/fn heaps_stars\([\s\S]*?\n}\n/, '')}`);
function flows(store: Uint32Array, at: number[][], body: string): Float32Array {
  const sent = new Float32Array(at.length * 8), rows = new Float32Array(4 + 384 * 4 + store.length + 3 & ~3); new Uint32Array(rows.buffer).set(store, 4 + 384 * 4);
  new WgslExec(new WgslParser().parse(`struct AirData { mist: vec4f, mists: array<vec4f, 384>, store: array<u32> }
@group(0) @binding(0) var<storage, read> air: AirData;
@group(0) @binding(1) var<storage, read> at: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> sent: array<vec4f>;
${water()}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let q = at[id.x]; ${body} }`)).dispatchWorkgroups('main', [at.length, 1, 1], { 0: { 0: rows, 1: new Float32Array(at.flatMap(p => [...p, 0, 0, 0, 0].slice(0, 4))), 2: sent } });
  return sent;
}
it('storm-lake: its water has the old small waves, and gathers the light on its bed as they did', () => {
  const own = /LAKE_WAVES = array<f32, 70>\(([^)]*)\)/.exec(heapsWgsl)![1]!.split(',').map(x => x.trim()).filter(Boolean).map(Number); lakeWaves().forEach((x, i) => expect(own[i]).toBeCloseTo(x, 5));
  const at = Array.from({ length: 48 }, (_, i) => { const r = 3 * 1.13 ** i, a = 1.2 + .7 * Math.sin(i * 2.3); return [r * Math.cos(a), r * Math.sin(a), [.01, .08, .4, 1.7][i % 4]!]; }), sun: [number, number] = [-.5, .35], want = lakeRipples(at.flat(), sun);
  const sent = flows(new Uint32Array(HEAPS_WORDS), at, `let r = heaps_ripple(q.xy, q.z); sent[2u * id.x] = vec4f(r.high, r.slope, r.spread); sent[2u * id.x + 1u] = vec4f(heaps_lake_net(q.xy, q.z, vec2f(${sun.map(x => x.toFixed(3)).join(', ')})), 0.0, 0.0, 0.0);`);
  const off = [0, 0, 0, 0, 0], most = [0, 0, 0, 0, 0]; at.forEach((_, i) => { for (let c = 0; c < 5; c++) { most[c] = Math.max(most[c]!, Math.abs(want[5 * i + c]!)); off[c] = Math.max(off[c]!, Math.abs(sent[8 * i + c]! - want[5 * i + c]!)); } });
  console.log('storm-lake water at', at.length, 'places: height, slopes, spread, net off by at most', off.map((x, c) => (x / most[c]!).toPrecision(2)).join(', '), 'of the most'); off.forEach((x, c) => expect(x / most[c]!).toBeLessThan(.01));
}, 300000);
for (const [id, was] of Object.entries((old as unknown as { waves: Record<string, number[][]> }).waves)) it(`${id}: its water has the old waves of the wind, and lies still where they left it`, () => {
  // The grid of clouds is a minute of the interpreter's work; the waves lie behind it. Here they lie behind an empty head.
  const w = pictureOf(id).waves!, waves = windWaves(w.wind, w.dir, w.longest), store = new Uint32Array(HEAPS_WORDS + waves.length); store.set(new Uint32Array(waves.buffer), HEAPS_WORDS); store[17] = HEAPS_WORDS; new Float32Array(store.buffer).set([w.still, ...w.from], 18);
  const sent = flows(store, was.map(q => q.slice(0, 3)), 'let r = heaps_waves(q.xy, q.z, 0.0); sent[2u * id.x] = vec4f(r.slope, r.spread, r.high);'), off = [0, 0, 0], most = [0, 0, 0]; was.forEach((q, i) => { for (let c = 0; c < 3; c++) { const now = c < 2 ? sent[8 * i + c]! : 2 * sent[8 * i + 2]! ** 2; most[c] = Math.max(most[c]!, Math.abs(q[3 + c]!)); off[c] = Math.max(off[c]!, Math.abs(now - q[3 + c]!)); } });
  console.log(id, 'waves at', was.length, 'places: slopes and their spread off by at most', off.map((x, c) => (x / most[c]!).toPrecision(2)).join(', '), 'of the most'); off.forEach((x, c) => expect(x / most[c]!).toBeLessThan(.02));
}, 300000);
it('moon-bog: has the old stars, each where it stood and as bright, but a pixel wide', () => {
  const was = (old as unknown as { stars: number[][] }).stars, sent = flows(new Uint32Array(HEAPS_WORDS), was.map(q => q.slice(0, 3)), 'sent[2u * id.x] = vec4f(heaps_star(q.xyz, 0.0), 0.0);'); let lit = 0;
  was.forEach((q, i) => { for (let c = 0; c < 3; c++) expect(Math.abs(sent[8 * i + c]! - q[3 + c]!), String(i)).toBeLessThan(.02 * Math.max(.1, q[3 + c]!)); if (q[4]! > .02) lit++; }); expect(lit).toBeGreaterThan(20);
}, 300000);
